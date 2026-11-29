// Node runner: all HTTP retrieval, HTML parsing and the bounded decision loop.
import {DiscoveryTransport} from '../discovery/transport.ts';
import {primaryAllowed,extractDocumentClaims,type Proof} from '../automation/verification.ts';
import {documentProof,primaryRegion} from '../automation/collect-verification.ts';
import {plainText} from '../discovery/expansion.ts';
import {limits,documentSchema,type EvidenceDocument,type Assignment,type VerificationSubmission} from './contract.ts';
import {evaluateBundle,permittedLink} from './evaluate.ts';
import {publicFetch} from './public-fetch.ts';
// Optional future extractor boundary. The only supported implementation today is
// deterministic; no model SDK, key, provider or network inference exists here.
export type ExtractionAdapter={kind:'deterministic';extract:(html:string,url:string,at:string)=>Proof};
const deterministic:ExtractionAdapter={kind:'deterministic',extract:documentProof};
export function officialLinks(html:string,url:string){
 const links:NonNullable<EvidenceDocument['evidenceLinks']>=[],issues:NonNullable<EvidenceDocument['evidenceLinkIssues']>=[];
 for(const m of primaryRegion(html).region.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
  const label=plainText(m[2]!).slice(0,160);if(!label)continue;
  const kind=/\brules\b|règlement|participation conditions|eligibility|شروط المشاركة|القواعد/i.test(label)?'rules':/register|registration|sign up|formulaire|candidature|join the jam|التسجيل/i.test(label)?'application':null;
  if(!kind)continue;try{const target=new URL(plainText(m[1]!),url);target.hash='';if(!permittedLink(url,target.href)){if(!issues.includes('unapproved_official_evidence_link'))issues.push('unapproved_official_evidence_link');continue;}if(target.href===url||links.some(l=>l.url===target.href))continue;if(links.length===3){if(!issues.includes('official_links_truncated'))issues.push('official_links_truncated');break;}links.push({url:target.href,label,kind});}catch{/* Invalid or unapproved URL is never fetched. */}
 }return {links,issues};
}
export async function verifyCandidate(candidate:Assignment,{fetcher=publicFetch,clock=()=>new Date(),wall=()=>Date.now(),pause=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms)),extractor=deterministic,transport:shared}:{fetcher?:typeof fetch;clock?:()=>Date;wall?:()=>number;pause?:(ms:number)=>Promise<void>;extractor?:ExtractionAdapter;transport?:DiscoveryTransport}={}){
 const started=wall(),origin=new URL(candidate.eventUrl).origin,transport=shared??new DiscoveryTransport(null,[origin],fetcher,wall,pause,1000),initialRequests=transport.requests,initialBytes=transport.bytes,documents:EvidenceDocument[]=[],steps:{action:string;url?:string;missing?:string[];reasons?:string[]}[]=[];
 let stop:VerificationSubmission['stop']='no_permitted_link';
 let failure:VerificationSubmission['failure'];
 const elapsed=()=>Math.max(0,wall()-started),budget=()=>transport.requests-initialRequests<limits.requests&&elapsed()<limits.candidateMs;
 if(!primaryAllowed(candidate.source,candidate.eventUrl)||!permittedLink(candidate.eventUrl,candidate.eventUrl))stop='unaudited_primary_origin';
 else{
  const queue=[candidate.eventUrl],visited=new Set<string>();
  while(queue.length&&documents.length<limits.documents&&budget()){
   const url=queue.shift()!;if(visited.has(url))continue;visited.add(url);
   try{
    steps.push({action:'fetch',url});const remaining=limits.requests-(transport.requests-initialRequests),html=await transport.text(url,limits.documentBytes,remaining,'verification:'+candidate.source),p=extractor.extract(html,url,clock().toISOString());
    const related=officialLinks(html,url),document=documentSchema.parse({...p,evidenceLinks:related.links,evidenceLinkIssues:related.issues});documents.push(document);
    const assessment=evaluateBundle(candidate,documents,clock());steps.push({action:'inspect',url,missing:assessment.missing,reasons:assessment.reasons});
    if(assessment.conflicts.length){stop='conflict';break;}
    if(assessment.reasons.some(r=>['registration_expired','event_finished'].includes(r))){stop='closed_or_historical';break;}
        // Examine application first, then published rules. Never search off-site or
    // fetch a URL merely supplied in a candidate's untrusted text.
    const links=[...(p.links??[]).map(l=>({...l,kind:'application'})),...document.evidenceLinks??[]].sort((a,b)=>Number(a.kind==='rules')-Number(b.kind==='rules'));
    for(const link of links)if(permittedLink(candidate.eventUrl,link.url)&&!visited.has(link.url)&&!queue.includes(link.url))queue.push(link.url);
    if(assessment.outcome==='facts-verified'&&!queue.length){stop='complete';break;}
   }catch(error){const message=String(error);failure=/Private or reserved DNS/i.test(message)?'DNS_PRIVATE':/ENOTFOUND|EAI_AGAIN/i.test(message)?'DNS_FAILURE':/TLS|certificate/i.test(message)?'TLS_FAILURE':/Redirect/i.test(message)?'REDIRECT_REFUSED':/robots|disallowed/i.test(message)?'ROBOTS_DENIED':/byte budget|size exceeded/i.test(message)?'SIZE_LIMIT':/timeout|aborted/i.test(message)?'TIMEOUT':/HTTP 403/i.test(message)?'HTTP_403':/HTTP 429/i.test(message)?'HTTP_429':/HTTP 5\d\d/i.test(message)?'HTTP_5XX':/encoding/i.test(message)?'UNSUPPORTED_ENCODING':'UNAVAILABLE';stop=/robots|403|429|disallowed/i.test(message)?'access_restricted':/budget|size|Response byte/i.test(message)?'budget_exhausted':/Zod|Invalid|size exceeded/i.test(message)?'invalid_document':'unavailable';break;}
  }
  if((queue.length||!budget())&&stop==='no_permitted_link')stop='budget_exhausted';
 }
 const summary=evaluateBundle(candidate,documents,clock()),metrics={requests:transport.requests-initialRequests,bytes:transport.bytes-initialBytes,durationMs:elapsed()};
 return {candidate,documents,summary,stop,failure,metrics,steps};
}
