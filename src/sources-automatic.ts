import { XMLParser, XMLValidator } from "fast-xml-parser";
import { z } from "zod";
import {createHash} from 'node:crypto';
import type { Batch, Source } from "./importer.ts";
import type { Candidate, ReviewRow } from "./model.ts";
import { discoverySources, opportunityTitle } from "./discovery-config.ts";
import type { DiscoverySource } from "./discovery-config.ts";

const HACK_CLUB = "https://hackclub.com/api/v1/events";
const UCA = "https://cim.uca.ma/feed/";
export type Fetcher = typeof fetch;
// An already bounded transport can supply decoded text without a second
// Response/UTF-8 stream round-trip. Legacy callers retain downloadText.
export type SourceTextReader = (href:string,accept:string,attempt:()=>void)=>Promise<string>;

const hackClubFeed = z.object({
  data: z.array(z.object({
    id: z.string(),
    name: z.string(),
    url: z.url({ protocol: /^https?$/ }).nullable(),
    format: z.enum(["online", "in-person", "both"]).nullable(),
    description: z.string().nullable(),
    startDate: z.iso.date(),
    endDate: z.iso.date().nullable(),
  })),
  meta: z.object({ count: z.number().int().nonnegative() }),
}).refine((value) => value.meta.count === value.data.length, "Hack Club count mismatch");

const ucaFeed = z.object({
  rss: z.object({
    channel: z.object({
      title: z.string(),
      item: z.array(z.object({
        title: z.string(),
        link: z.url({ protocol: /^https?$/ }),
        guid: z.string().min(1).optional(),
      })).default([]),
    }),
  }),
});

export async function downloadText(
  fetcher: Fetcher, href: string, accept: string, attempt: () => void = () => {},
) {
  for (let index = 0; index < 3; index++) {
    attempt();
    let retry = true;
    try {
      const initial=new URL(href),signal=AbortSignal.timeout(8_000);
      let current=initial,response:Response,redirects=0;
      for(;;){
        response=await fetcher(current.href,{headers:{accept},signal,redirect:'manual'});
        if(![301,302,303,307,308].includes(response.status))break;
        await response.body?.cancel();
        const location=response.headers.get('location');
        let next:URL;try{if(!location)throw new Error();next=new URL(location,current);}catch{retry=false;throw new Error(`Invalid source redirect from ${initial.origin}`);}
        if(next.origin!==initial.origin||next.username||next.password||++redirects>3){retry=false;throw new Error(`Source redirect refused from ${initial.origin}; review the configured official URL`);}
        current=next;
      }
      if (!response.ok) {
        retry = response.status === 408 || response.status === 429 || response.status >= 500;
        await response.body?.cancel();
        throw new Error(`HTTP ${response.status} from ${href}`);
      }
      const reader = response.body?.getReader();
      if (!reader) throw new Error(`Empty body from ${href}`);
      const decoder = new TextDecoder();
      let size = 0, body = "";
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 2 * 1024 * 1024) {
            retry = false;
            throw new Error(`Source response exceeds 2 MiB: ${href}`);
          }
          body += decoder.decode(value, { stream: true });
        }
        return body + decoder.decode();
      } finally {
        await reader.cancel();
      }
    } catch (error) {
      if(error instanceof Error&&'retryable' in error&&error.retryable===false)throw error;
      if (!retry || index === 2) {
        if(error instanceof Error&&['AbortError','TimeoutError'].includes(error.name))throw new Error(`Source request timed out (8 seconds per attempt): ${href}`);
        throw error;
      }
      await new Promise<void>((resolve) => setTimeout(resolve, 250 * (index + 1)));
    }
  }
  throw new Error("Unreachable retry state");
}

type FeedRow = Omit<Candidate, "provenance">;
type Discovered = { externalId: string; row: FeedRow; sourceText?:string };
function validRss(xml: string) {
  // Article HTML in CDATA is text; reject DTD/entity declarations in the XML itself.
  const markup = xml.replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "");
  return !/<!DOCTYPE|<!ENTITY/i.test(markup) && XMLValidator.validate(xml) === true;
}

function select(
  name: string, feedUrl: string, rows: Discovered[], reviews: ReviewRow[], checkedAt: string,
): Batch {
  const selected = new Map(reviews.filter((row) => row.source === name)
    .map((row) => [row.externalId, row.facts]));
  const seen = new Set<string>();
  const records: Candidate[] = [];
  const needsReview: NonNullable<Batch["needsReview"]> = [];
  for (const { externalId, row } of rows) {
    if (seen.has(externalId)) throw new Error(`Duplicate feed ID: ${externalId}`);
    seen.add(externalId);
    const facts = selected.get(externalId);
    if (!facts) {
      needsReview.push({ externalId, title: row.title, url: row.eventUrl });
    } else {
      records.push({
        ...row, ...facts, provenance: { source: name, externalId, method: "automatic", url: feedUrl, checkedAt },
      });
    }
  }
  return {
    records, needsReview, missingReviewedIds: [...selected.keys()].filter((id) => !seen.has(id)),
    observations: rows.map(({ externalId, row, sourceText }) => ({
      source: name, externalId, feedUrl, checkedAt, fields: {...row,...(sourceText?{
        sourceText:sourceText.slice(0,8192),sourceTextTruncated:sourceText.length>8192,
        sourceTextDigest:createHash('sha256').update(sourceText).digest('hex'),
      }:{})},
    })),
  };
}

export function automaticSources(
  reviews: ReviewRow[], fetcher: Fetcher = fetch, checkedAt = (_source: string) => new Date().toISOString(),
  onAttempt = (_source: string) => {},
  textReader?:SourceTextReader,
): Source[] {
  const readText=textReader??((href:string,accept:string,attempt:()=>void)=>downloadText(fetcher,href,accept,attempt));
  const reviewed = (source: string, externalId: string) =>
    reviews.some((row) => row.source === source && row.externalId === externalId);
  return [
    {
      name: "uca-rss",
      async load() {
        const xml = await readText(UCA, "application/rss+xml", () => onAttempt("uca-rss"));
        if (!validRss(xml)) {
          throw new Error("Invalid UCA RSS document");
        }
        const parsed: unknown = new XMLParser({
          parseTagValue: false, htmlEntities: true,
          isArray: (_name, path) => path === "rss.channel.item",
        }).parse(xml);
        const { rss } = ucaFeed.parse(parsed);
        return select("uca-rss", UCA, rss.channel.item
          .filter((item) => reviewed("uca-rss", item.guid ?? item.link) || opportunityTitle(item.title))
          .map((item) => ({
            externalId: item.guid ?? item.link,
            // RSS pubDate is when the news was posted, not an event date.
            row: { title: item.title, eventUrl: item.link, category: "morocco", format: "unknown" },
          })), reviews, checkedAt("uca-rss"));
      },
    },
    {
      name: "hack-club",
      async load() {
        const body = await readText(HACK_CLUB, "application/json", () => onAttempt("hack-club"));
        const { data } = hackClubFeed.parse(JSON.parse(body));
        return select("hack-club", HACK_CLUB, data.flatMap((event) => {
          // "both" programs can be online qualifiers for an in-person hackathon.
          if (event.format !== "online" || !event.url
            || (!reviewed("hack-club", event.id)
              && !/\b(?:hackathon|jam)\b/i.test(`${event.name} ${event.description ?? ""}`))) return [];
          return [{
            externalId: event.id,
            sourceText:event.description??undefined,
            row: {
              title: event.name, eventUrl: event.url, category: "international-online", format: "online",
              eventStart: event.startDate, eventEnd: event.endDate,
            },
          }];
        }), reviews, checkedAt("hack-club"));
      },
    },
  ];
}

export const dailySourceNames = discoverySources.filter(({ enabled }) => enabled).map(({ id }) => id);

export function rssSource(
  config: DiscoverySource, reviews: ReviewRow[], fetcher: Fetcher = fetch,
  clock = () => new Date(), onAttempt = (_source: string) => {},
  textReader?:SourceTextReader,
): Source {
  return {
    name: config.id,
    async load() {
      const xml = await (textReader??((href,accept,attempt)=>downloadText(fetcher,href,accept,attempt)))(config.url, "application/rss+xml, application/xml", () => onAttempt(config.id));
      if (!validRss(xml)) throw new Error(`Invalid RSS document from ${config.id}`);
      const parsed: unknown = new XMLParser({
        parseTagValue: false, htmlEntities: true, isArray: (_name, path) => path === "rss.channel.item",
      }).parse(xml);
      const { rss } = ucaFeed.parse(parsed);
      const entries = rss.channel.item.filter((item) => {
        if (reviews.some((r) => r.source === config.id && r.externalId === (item.guid ?? item.link))) return true;
        return config.match === "game-off"
          ? /\bgame off\b/i.test(item.title) && !/\bwinners?\b|\bresults\b|\bhighlights\b/i.test(item.title)
          : opportunityTitle(item.title);
      });
      return select(config.id, config.url, entries.map((item) => ({
        externalId: item.guid ?? item.link,
        row: { title: item.title, eventUrl: item.link, category: config.category, format: "unknown" },
      })), reviews, clock().toISOString());
    },
  };
}

export function dailySources(
  reviews: ReviewRow[], fetcher: Fetcher = fetch,
  clock = () => new Date(), onAttempt = (_source: string) => {},
  registry: DiscoverySource[] = discoverySources,
  textReader?:SourceTextReader,
): Source[] {
  const legacy = automaticSources(reviews, fetcher, () => clock().toISOString(), onAttempt,textReader);
  return registry.filter(({ enabled }) => enabled).map((config) => {
    if (config.kind === "hack-club") {
      if (config.id !== "hack-club" || config.url !== HACK_CLUB) throw new Error("Unknown Hack Club API configuration");
      return legacy[1]!;
    }
    return rssSource(config, reviews, fetcher, clock, onAttempt,textReader);
  });
}
