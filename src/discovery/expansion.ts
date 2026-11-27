import {z} from 'zod';
import type {Database} from '../local-d1.ts';
import type {Source} from '../importer.ts';
import {opportunityTitle} from '../discovery-config.ts';
import {DiscoveryTransport,publicUrl,contentHash} from './transport.ts';
import registry from '../../data/discovery-registry.json' with {type:'json'};
const entry=z.strictObject({id:z.string().regex(/^[a-z][a-z0-9-]+$/),name:z.string(),url:z.url({protocol:/^https$/}),scope:z.enum(['morocco','international-online']),category:z.string(),languages:z.array(z.enum(['en','fr','ar'])),state:z.enum(['approved','proposed']),enabled:z.boolean(),workerEnabled:z.boolean().default(true),adapter:z.enum(['baseline','html-index','manual']),linkPrefix:z.string().startsWith('/'),maxBytes:z.number().int().min(1024).max(2097152),requestBudget:z.number().int().min(1).max(6),reliability:z.string(),evidence:z.array(z.url()),access:z.string(),value:z.string()});
export function parseRegistry(value:unknown){const rows=z.array(entry).parse(value);if(new Set(rows.map(r=>r.id)).size!==rows.length)throw new Error('Duplicate registry ID');for(const r of rows){publicUrl(r.url,[new URL(r.url).origin]);if(r.enabled&&(r.state!=='approved'||r.adapter==='manual'))throw new Error('Unapproved monitoring configuration');}return rows;}
export const discoveryRegistry=parseRegistry(registry);
export function plainText(value:string){return value.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ').replace(/<[^>]*>/g,' ').replace(/&(?:amp|quot|apos|lt|gt|nbsp);|&#(?:x[\da-f]+|\d+);/gi,e=>{const named:Record<string,string>={'&amp;':'&','&quot;':'"','&apos;':"'",'&lt;':'<','&gt;':'>','&nbsp;':' '};if(named[e.toLowerCase()])return named[e.toLowerCase()]!;const n=e.toLowerCase().startsWith('&#x')?parseInt(e.slice(3),16):parseInt(e.slice(2),10);return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):'�';}).replace(/\s+/g,' ').trim();}
export function parseIndex(html:string,url:string,prefix:string,onlineOnly=false){
 const clean=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' '),origin=new URL(url).origin,seen=new Set<string>(),rows: {title:string;eventUrl:string;sourceText:string}[]=[];let scanned=0;
 for(const match of clean.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a\s*>/gi)){
  if(++scanned>5000)throw new Error('HTML anchor budget exceeded');
  let u:URL;try{u=publicUrl(new URL(plainText(match[1]!),url).href,[origin]);}catch{continue;}u.hash='';if(!u.pathname.startsWith(prefix)||u.pathname===prefix||u.search||seen.has(u.href))continue;
  const raw=plainText(match[2]!),heading=/<(?:h[1-6]|strong)\b[^>]*>([\s\S]*?)<\/(?:h[1-6]|strong)>/i.exec(match[2]!);const title=heading?plainText(heading[1]!):raw;
  if(!opportunityTitle(raw)||onlineOnly&&!/\b(?:async|online)\b/i.test(raw))continue;
  // Outcomes remain auditable in the quality report, but don't become applications.
  if(/cl[oô]ture|r[eé]sultats?|winners?|remport|victoire|f[eé]licitations|se distinguent|highlights|recap/iu.test(title))continue;
  seen.add(u.href);rows.push({title:title.slice(0,300),eventUrl:u.href,sourceText:raw.slice(0,2000)});if(rows.length>=20)break;
 }return rows;
}
export function expansionSources(db:Database,fetcher:typeof fetch=fetch,now=()=>new Date(),sourceIds?:string[]){
 const selected=discoveryRegistry.filter(r=>r.state==='approved'&&r.enabled&&r.adapter==='html-index'&&(!sourceIds||sourceIds.includes(r.id)));
 const transport=new DiscoveryTransport(db,[...new Set(selected.map(r=>new URL(r.url).origin))],fetcher,()=>now().getTime());
 const sources:Source[]=selected.map(config=>({name:config.id,attempts:()=>transport.sourceRequests.get(config.id)??0,load:async()=>{const html=await transport.text(config.url,config.maxBytes,config.requestBudget,config.id);const rows=parseIndex(html,config.url,config.linkPrefix,config.scope==='international-online');const checkedAt=now().toISOString(),digest=contentHash(html),responseBytes=new TextEncoder().encode(html).length;return {records:[],needsReview:rows.map(r=>({externalId:r.eventUrl,title:r.title,url:r.eventUrl})),observations:rows.map(row=>({source:config.id,externalId:row.eventUrl,feedUrl:config.url,checkedAt,fields:{...row,category:config.scope,format:'unknown',registrationStatus:'unknown',moroccoEligibility:{status:'unknown'},retrieval:{url:config.url,sha256:digest,bytes:responseBytes,method:'public-html-index'},sourceTextDigest:contentHash(row.sourceText)}}))};}}));
 return {sources,transport};
}
