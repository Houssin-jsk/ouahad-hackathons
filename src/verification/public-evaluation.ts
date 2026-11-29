// No Worker, API client, D1 runtime, auth or mail imports. Public fixture evaluation only.
import {z} from 'zod';
import {DiscoveryTransport} from '../discovery/transport.ts';
import {primaryAllowed} from '../automation/verification.ts';
import {verifyCandidate} from './runner.ts';
import {limits,hash,type Assignment} from './contract.ts';
import {createPublicFetch,type DnsObservation} from './public-fetch.ts';
const item=z.strictObject({id:z.string().regex(/^[a-z0-9-]{1,80}$/),source:z.string().max(80),title:z.string().max(300),eventUrl:z.url({protocol:/^https$/}).max(2048),category:z.enum(['morocco','international-online'])});
export const fixtureSchema=z.strictObject({version:z.literal(1),provenance:z.string().max(300),candidates:z.array(item).min(1).max(5),priorPublicReferences:z.array(z.strictObject({eventUrl:z.url({protocol:/^https$/}),provenance:z.string().max(300)})).max(4)});
export function publicFixtureSet(input:unknown){const f=fixtureSchema.parse(input),seen=new Map<string,z.infer<typeof item>>();for(const row of f.candidates){if(!primaryAllowed(row.source,row.eventUrl))throw Error('Fixture outside approved primary origins');const key=hash(row.source+'\n'+row.eventUrl),old=seen.get(key);if(old&&JSON.stringify(old)!==JSON.stringify(row))throw Error('Conflicting fixture identities');seen.set(key,row);}if(seen.size>limits.candidates)throw Error('Too many public fixtures');return {fixture:f,unique:[...seen.values()],duplicatesRemoved:f.candidates.length-seen.size,digest:hash(JSON.stringify(f))};}
export function requireEvaluationEnvironment(env:NodeJS.ProcessEnv){
 if(['VERIFICATION_RUNNER_SECRET','VERIFICATION_RUNNER_ORIGIN','DISCOVERY_INTAKE_SECRET','AUTOMATION_VERIFIER_SECRET','RESEND_API_KEY','EMAIL_ENCRYPTION_KEY','GOOGLE_CLIENT_SECRET','CLOUDFLARE_API_TOKEN','CLOUDFLARE_API_KEY','OUAHAD_D1_PATH'].some(k=>Boolean(env[k])))throw Error('Evaluation must not receive production/intake/database/email credentials');
}
export async function evaluatePublicFixtures(input:unknown,{fetcher,clock=()=>new Date(),wall=()=>Date.now(),pause=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms)),cache=new Map<string,any>()}:{fetcher?:typeof fetch;clock?:()=>Date;wall?:()=>number;pause?:(ms:number)=>Promise<void>;cache?:Map<string,any>}={}){
 const set=publicFixtureSet(input),started=wall(),deadline=started+limits.runMs,dns:DnsObservation[]=[],usage=process.resourceUsage(),raw=fetcher??createPublicFetch(event=>dns.push(event));let candidateDeadline=deadline;
 const bounded:typeof fetch=async(url,init)=>{const remaining=Math.min(candidateDeadline,deadline)-wall();if(remaining<=0)throw Error('Time budget exhausted');return raw(url,{...init,signal:AbortSignal.any([...(init?.signal?[init.signal]:[]),AbortSignal.timeout(Math.max(1,Math.min(8000,remaining)))])});};
 const boundedPause=async(ms:number)=>{if(wall()+ms>Math.min(candidateDeadline,deadline))throw Error('Time budget exhausted');await pause(ms);};
 const transport=new DiscoveryTransport(null,[...new Set(set.unique.map(f=>new URL(f.eventUrl).origin))],bounded,wall,boundedPause,1000),results=[];let replayed=0;
 for(const [i,f]of set.unique.entries()){
  const key=hash(f.source+'\n'+f.eventUrl);if(cache.has(key)){results.push(cache.get(key));replayed++;continue;}
  if(wall()>=deadline||transport.requests>=limits.runRequests)break;
  const candidate:Assignment={id:'e-'+(i+1),evidenceId:i+1,source:f.source,externalId:f.eventUrl,title:f.title,eventUrl:f.eventUrl,category:f.category,fingerprint:hash(JSON.stringify(f)),reviewVersion:0,knownDuplicate:set.fixture.priorPublicReferences.some(r=>r.eventUrl===f.eventUrl)};
  candidateDeadline=Math.min(deadline,wall()+limits.candidateMs);const r=await verifyCandidate(candidate,{transport,clock,wall,pause:boundedPause});
  // Only structured public facts/citations and hashes are emitted. Never raw HTML,
  // complete text snapshots, process environment or credentials.
  const result={fixtureId:f.id,source:f.source,title:f.title,url:f.eventUrl,stop:r.stop,failure:r.failure??null,summary:r.summary,metrics:r.metrics,steps:r.steps,publication:false};cache.set(key,result);results.push(result);
 }
 const after=process.resourceUsage();return {version:1,mode:'public-fixture-evaluation-only',evaluatedAt:clock().toISOString(),fixtureDigest:set.digest,fixtureProvenance:set.fixture.provenance,inputRecords:set.fixture.candidates.length,distinctCandidates:set.unique.length,duplicateInputsRemoved:set.duplicatesRemoved,completed:results.length,replayed,partial:results.length<set.unique.length,primaryRetrievals:{successful:results.filter(r=>r.summary.documents.length>0).length,failed:results.filter(r=>r.summary.documents.length===0).length},documentsRetrieved:results.reduce((n,r)=>n+r.summary.documents.length,0),citedClaims:results.reduce((n,r)=>n+r.summary.confirmed.length,0),factsVerified:results.filter(r=>r.summary.outcome==='facts-verified').length,requestAttempts:transport.requests,responseBytes:transport.bytes,wallMs:wall()-started,nodeProcessCpuMs:(after.userCPUTime+after.systemCPUTime-usage.userCPUTime-usage.systemCPUTime)/1000,peakResidentKiB:after.maxRSS,dns,results,boundaries:{productionApiCalls:0,D1Access:false,publication:false,notifications:false,AI:false},limits};
}
