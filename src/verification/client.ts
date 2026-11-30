import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {dirname} from 'node:path';
import {z} from 'zod';
import {DiscoveryTransport} from '../discovery/transport.ts';
import {primaryAllowed} from '../automation/verification.ts';
import {signedHeaders,verificationBase,assignmentSchema,resultSchema,limits,type Assignment,type VerificationSubmission} from './contract.ts';
import {verifyCandidate} from './runner.ts';
import {publicFetch} from './public-fetch.ts';
import {evaluateBundle} from './evaluate.ts';
const claimedSchema=z.object({runId:z.string(),expiresAt:z.iso.datetime(),candidates:z.array(assignmentSchema).max(limits.candidates)});
export function runnerOrigin(value:string,local=false){const u=new URL(value);if(u.username||u.password||u.search||u.hash||u.pathname!=='/'||!(u.protocol==='https:'||local&&u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname)))throw Error('Exact HTTPS origin or explicit local loopback required');return u.origin;}
async function boundedJson(response:Response){const reader=response.body?.getReader();if(!reader)throw Error('Empty verification API response');let body='',size=0;const decoder=new TextDecoder();try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536)throw Error('API response size exceeded');body+=decoder.decode(value,{stream:true});}return JSON.parse(body+decoder.decode());}finally{await reader.cancel();}}
export async function verificationRequest(origin:string,path:string,secret:string,input:object,{fetcher=fetch,clock=()=>new Date(),pause=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms)),deadline=Infinity,wall=()=>Date.now()}:{fetcher?:typeof fetch;clock?:()=>Date;pause?:(ms:number)=>Promise<void>;deadline?:number;wall?:()=>number}={}){
 if(!/^[a-f0-9]{64}$/.test(secret))throw Error('Dedicated verification secret required');const body=JSON.stringify(input);if(Buffer.byteLength(body)>limits.bytes)throw Error('Verification request size exceeded');
 for(let attempt=0;;attempt++)try{const remaining=deadline-wall();if(remaining<=0)throw Error('Run time budget exhausted');const response=await fetcher(origin+path,{method:'POST',redirect:'error',headers:signedHeaders(secret,path,body,clock()),body,signal:AbortSignal.timeout(Math.max(1,Math.min(15000,remaining)))});
  if(!response.ok){await response.body?.cancel();const error=new Error('Verification API HTTP '+response.status);if(response.status>=500&&attempt<1){await pause(500);continue;}throw error;}return await boundedJson(response);
 }catch(error){if(attempt>=1||/HTTP (?:4\d\d)|budget exhausted/.test(String(error))||deadline-wall()<=500)throw error;await pause(500);}
}
export async function runVerification({origin,secret,runId,submit=false,limit=2,daily=false,candidateIds,checkpoint,apiFetch=fetch,sourceFetch=publicFetch,clock=()=>new Date(),wall=()=>Date.now(),pause=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms))}:{origin:string;secret:string;runId:string;submit?:boolean;limit?:number;daily?:boolean;candidateIds?:string[];checkpoint:string;apiFetch?:typeof fetch;sourceFetch?:typeof fetch;clock?:()=>Date;wall?:()=>number;pause?:(ms:number)=>Promise<void>}){
 const started=wall(),deadline=started+limits.runMs,claim=claimedSchema.parse(await verificationRequest(origin,verificationBase+'/claim',secret,{version:1,runId,limit,...daily?{selection:'daily'}:{},...candidateIds?{candidateIds}:{}},{fetcher:apiFetch,clock,pause,deadline,wall}));
 const cached:Record<string,VerificationSubmission>={};try{const old=JSON.parse(await readFile(checkpoint,'utf8'));if(old.runId!==runId||old.origin!==origin)throw Error('Checkpoint belongs to another run/origin');for(const [id,value]of Object.entries(old.submissions??{}))cached[id]=resultSchema.parse(value);}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
 await mkdir(dirname(checkpoint),{recursive:true});
 const save=async()=>{const temporary=checkpoint+'.'+randomUUID()+'.tmp';await writeFile(temporary,JSON.stringify({version:1,runId,origin,submissions:cached},null,2),{mode:0o600,flag:'wx'});await rename(temporary,checkpoint);};
 const origins=[...new Set(claim.candidates.filter(a=>primaryAllowed(a.source,a.eventUrl)).map(a=>new URL(a.eventUrl).origin))];
 let candidateDeadline=deadline;
 const boundedSource:typeof fetch=async(input,init)=>{const remaining=Math.min(deadline,candidateDeadline)-wall();if(remaining<=0)throw Error('Run/candidate budget exhausted');return sourceFetch(input,{...init,signal:AbortSignal.any([...(init?.signal?[init.signal]:[]),AbortSignal.timeout(Math.max(1,Math.min(8000,remaining)))])});};
 const boundedPause=async(ms:number)=>{if(wall()+ms>Math.min(candidateDeadline,deadline))throw Error('Time budget exhausted');await pause(ms);};
 const transport=new DiscoveryTransport(null,origins,boundedSource,wall,boundedPause,1000),results=[];
 for(const candidate of claim.candidates){
  if(wall()>=deadline||transport.requests>=limits.runRequests)break;
  candidateDeadline=Math.min(deadline,wall()+limits.candidateMs);let payload=cached[candidate.id],steps:unknown[]=[];
  if(payload){if(payload.fingerprint!==candidate.fingerprint)throw Error('Checkpoint evidence changed');}
  else{const result=await verifyCandidate(candidate,{clock,wall,pause:boundedPause,transport});steps=result.steps;payload=resultSchema.parse({version:1,runId,candidateId:candidate.id,fingerprint:candidate.fingerprint,documents:result.documents,stop:result.stop,failure:result.failure,metrics:result.metrics});cached[candidate.id]=payload;await save();}
  let response=null;
  if(submit)try{response=await verificationRequest(origin,verificationBase+'/results',secret,payload,{fetcher:apiFetch,clock,pause,deadline,wall});}catch(error){const status=/Verification API HTTP (400|409)\b/.exec(String(error))?.[1];if(!status)throw error;response={accepted:false,status:Number(status),summary:{outcome:'needs-review',reasons:['candidate_changed_or_result_rejected'],publication:{allowed:false}}};}
  results.push({candidateId:candidate.id,title:candidate.title,url:candidate.eventUrl,source:candidate.source,submitted:submit,reusedCheckpoint:steps.length===0,response,summary:response?.summary??evaluateBundle(candidate,payload.documents,clock()),metrics:payload.metrics,stop:payload.stop,steps});
 }
 return {version:1,runId,mode:submit?'verification-to-owner-review':'verification-only-no-submission',at:clock().toISOString(),assigned:claim.candidates.length,completed:results.length,accepted:results.filter(r=>r.response?.accepted).length,partial:results.length<claim.candidates.length,externalRequests:transport.requests,externalBytes:transport.bytes,durationMs:wall()-started,results,publication:false,AI:false};
}
