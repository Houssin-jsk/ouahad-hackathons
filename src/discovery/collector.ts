// Node collection: no D1 binding, browser session, OAuth or email credentials.
import {attestProof} from '../automation/verification.ts';
import {retrieveVerification} from '../automation/collect-verification.ts';
import {dailySources} from '../sources-automatic.ts';
import {discoverySources} from '../discovery-config.ts';
import {discoveryRegistry,parseIndex} from './expansion.ts';
import {DiscoveryTransport,contentHash} from './transport.ts';
import {candidateSchema,validateIntake,intakeLimits,batchId,signingHeaders,digest,type IntakeBatch} from './intake-contract.ts';

export function collectionSources(ids?:string[]){const selected=discoveryRegistry.filter(s=>s.enabled&&s.state==='approved'&&s.adapter!=='manual'&&(!ids||ids.includes(s.id)));if(ids&&(ids.length!==new Set(ids).size||selected.length!==ids.length)||!selected.length)throw new Error('Unknown, disabled or unapproved source selection');return selected;}
function failureCode(error:unknown):NonNullable<IntakeBatch['error']>{const message=String(error),http=/HTTP ([1-5]\d{2})/.exec(message);return /robots|disallowed/i.test(message)?'ROBOTS_DENIED':/rate limited/i.test(message)?'RATE_LIMITED':/byte|exceeds|budget|size/i.test(message)?'SIZE_LIMIT':/Timeout|aborted/i.test(message)?'TIMEOUT':http?'HTTP_'+http[1]:/Invalid|duplicate|schema/i.test(message)?'INVALID_SOURCE':'UNAVAILABLE';}
export async function collectExternal({ids,runId,fetcher=fetch,clock=()=>new Date(),mode='live',pause,verify=false,verifierKey,candidateLimit}:{ids?:string[];runId:string;fetcher?:typeof fetch;clock?:()=>Date;mode?:'live'|'recorded';verify?:boolean;verifierKey?:string;candidateLimit?:number;pause?:(ms:number)=>Promise<void>}){
 if(!/^[a-zA-Z0-9_-]{1,100}$/.test(runId))throw new Error('Invalid collection run ID');
 if(candidateLimit!==undefined&&(!Number.isInteger(candidateLimit)||candidateLimit<1||candidateLimit>intakeLimits.parts))throw Error('Invalid candidate cap');
 const sources=collectionSources(ids),transport=new DiscoveryTransport(null,[...new Set(sources.map(s=>new URL(s.url).origin))],fetcher,()=>clock().getTime(),pause,1000),batches:IntakeBatch[]=[],results=[];
 for(const s of sources){const startedRequests=transport.requests;let body='',checkedAt=clock().toISOString();
  try{
   const readText=async(href:string)=>{if(href!==s.url)throw new Error('Source URL mismatch');body=await transport.text(href,s.maxBytes,s.requestBudget,s.id);return body;};
   let rows:{externalId:string;fields:Record<string,unknown>}[];
   if(s.adapter==='baseline'){const adapter=dailySources([],fetcher,clock,undefined,discoverySources.filter(r=>r.id===s.id),readText)[0];if(!adapter)throw new Error('Invalid baseline adapter');const batch=await adapter.load();rows=(batch.observations??[]).map(o=>({externalId:o.externalId,fields:o.fields as Record<string,unknown>}));}
   else{await readText(s.url);rows=parseIndex(body,s.url,s.linkPrefix,s.scope==='international-online').map(r=>({externalId:r.eventUrl,fields:{...r,category:s.scope,format:'unknown',sourceTextDigest:contentHash(r.sourceText)}}));}
   const omitted=candidateLimit===undefined?0:Math.max(0,rows.length-candidateLimit);if(candidateLimit!==undefined)rows=rows.slice(0,candidateLimit);
   if(rows.length>intakeLimits.parts)throw new Error('Candidate batch budget exceeded');
   checkedAt=clock().toISOString();const retrieval={url:s.url,sha256:digest(body),bytes:new TextEncoder().encode(body).length,requests:transport.requests-startedRequests,mode};
   const candidates=rows.map(({externalId,fields:f})=>{const text=typeof f.sourceText==='string'?f.sourceText:undefined;return candidateSchema.parse({externalId,title:f.title,eventUrl:f.eventUrl,category:f.category,format:f.format??'unknown',...(f.eventStart!==undefined?{eventStart:f.eventStart}:{}),...(f.eventEnd!==undefined?{eventEnd:f.eventEnd}:{}),...(text!==undefined?{sourceText:text.slice(0,2048),sourceTextDigest:f.sourceTextDigest??digest(text),sourceTextTruncated:f.sourceTextTruncated===true||text.length>2048}:{}),registrationStatus:'unknown',moroccoEligibility:{status:'unknown'}});});
   const sourceBatches:IntakeBatch[]=[];for(const [part,candidate] of (candidates.length?candidates:[null]).entries()){let verification;if(verify&&candidate){try{verification=await retrieveVerification(s.id,candidate.eventUrl,transport,clock,mode);if(verifierKey)verification=attestProof(s.id,candidate.externalId,verification,verifierKey);}catch(error){verification={version:1 as const,url:candidate.eventUrl,retrievedAt:clock().toISOString(),failure:/robots|403|429|disallowed/i.test(String(error))?'access_restricted' as const:'unavailable' as const};if(new URL(candidate.eventUrl).origin!==new URL(s.url).origin)verification=undefined;}}sourceBatches.push(validateIntake({version:1,runId,source:s.id,checkedAt,part,parts:Math.max(1,candidates.length),outcome:'success',retrieval,candidate,...verification?{verification}:{}},clock()));}
   if(sourceBatches.some(b=>Buffer.byteLength(JSON.stringify(b))>intakeLimits.bytes))throw new Error('Normalized byte budget exceeded');batches.push(...sourceBatches);results.push({source:s.id,outcome:'success',candidates:candidates.length,omitted,requests:retrieval.requests,bytes:retrieval.bytes});
  }catch(error){const code=failureCode(error);const b=validateIntake({version:1,runId,source:s.id,checkedAt,part:0,parts:1,outcome:'failed',error:code,retrieval:{url:s.url,sha256:digest(body),bytes:new TextEncoder().encode(body).length,requests:transport.requests-startedRequests,mode},candidate:null},clock());batches.push(b);results.push({source:s.id,outcome:'failed',error:code,candidates:0,requests:b.retrieval.requests,bytes:b.retrieval.bytes});}
 }
 return {version:1 as const,runId,batches,results,metrics:{requests:transport.requests,bytes:transport.bytes,verificationDocuments:batches.filter(b=>b.verification).length}};
}
export function intakeTarget(value:string){const u=new URL(value);if(u.username||u.password||u.search||u.hash||u.pathname!=='/api/discovery/intake'||!(u.protocol==='https:'&&u.hostname==='hackathons.ouahad.space'&&!u.port||u.protocol==='http:'&&u.hostname==='127.0.0.1'))throw new Error('Use the production intake URL or explicit 127.0.0.1 local intake');return u.href;}
export async function sendExternal(batches:IntakeBatch[],{url,secret,fetcher=fetch,clock=()=>new Date(),pause=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms))}:{url:string;secret:string;fetcher?:typeof fetch;clock?:()=>Date;pause?:(ms:number)=>Promise<void>}){
 const target=intakeTarget(url);if(batches.some(b=>b.verification)&&new URL(target).hostname!=='127.0.0.1')throw new Error('Verification transport is local-only until separately approved for production');if(!/^[\x21-\x7e]{32,128}$/.test(secret))throw new Error('A dedicated intake secret is required');let accepted=0,replayed=0;
 for(const input of batches){const b=validateIntake(input,clock()),body=JSON.stringify(b),id=batchId(b);if(b.retrieval.mode==='recorded'&&new URL(target).hostname!=='127.0.0.1')throw new Error('Recorded examples may only be sent to local intake');if(Buffer.byteLength(body)>intakeLimits.bytes)throw new Error('Intake batch size exceeded');
  for(let attempt=0;;attempt++){
   let response:Response;try{response=await fetcher(target,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),headers:signingHeaders(secret,id,body,clock()),body});}catch{if(attempt===2)throw new Error('Intake unavailable; resume the saved public bundle');await pause(1000*(attempt+1));continue;}
   if(response.ok){let receipt;try{receipt=await response.json() as {accepted?:boolean;replay?:boolean};}catch{throw new Error('Invalid intake receipt');}if(!receipt.accepted)throw new Error('Invalid intake receipt');accepted++;if(receipt.replay)replayed++;break;}
   const status=response.status,retry=response.headers.get('Retry-After');await response.body?.cancel();if(attempt===2||status!==429&&status!==503&&status!==502&&status!==504)throw new Error(`Intake rejected batch (HTTP ${status}); saved bundle retained`);
   await pause(status===429?Math.min(65000,Math.max(1000,Number(retry??60)*1000||60000)):1000*(attempt+1));
  }
 }
 return {accepted,replayed};
}
