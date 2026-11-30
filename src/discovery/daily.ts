import {collectExternal,sendExternal} from './collector.ts';
import {dailySources,dailyBounds} from './daily-profile.ts';
import {createPublicFetch} from '../verification/public-fetch.ts';
import type {IntakeBatch} from './intake-contract.ts';
import {collectionReport} from './collection-report.ts';
const sleep=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
function budget(fetcher:typeof fetch,pause:(ms:number)=>Promise<void>,duration:number){
 const end=Date.now()+duration;
 const bounded:typeof fetch=async(url,init)=>{const left=end-Date.now();if(left<=0)throw Error('Daily time budget exhausted');return fetcher(url,{...init,signal:AbortSignal.any([...(init?.signal?[init.signal]:[]),AbortSignal.timeout(Math.max(1,left))])});};
 return {fetcher:bounded,pause:async(ms:number)=>{if(Date.now()+ms>=end)throw Error('Daily time budget exhausted');await pause(ms);}};
}
export async function collectDaily({runId,fetcher=createPublicFetch(),clock=()=>new Date(),pause=sleep,mode='live'}:{runId:string;fetcher?:typeof fetch;clock?:()=>Date;pause?:(ms:number)=>Promise<void>;mode?:'live'|'recorded'}){
 const bounded=budget(fetcher,pause,dailyBounds.collectionMs);
 return collectExternal({ids:dailySources(),runId,clock,mode,candidateLimit:dailyBounds.candidatesPerSource,...bounded});
}
export function validateDailyBundle(value:unknown,now=new Date()){
 const report=collectionReport(value,now),bundle=value as {batches:IntakeBatch[]},ids=dailySources();
 if(report.sources.length!==ids.length||report.sources.some(s=>!ids.includes(s.source))||bundle.batches.length>dailyBounds.batches||bundle.batches.some(b=>b.parts>dailyBounds.candidatesPerSource||b.verification))throw Error('Invalid daily source/batch profile');
 return report;
}
export async function sendDaily(value:unknown,{url,secret,fetcher=fetch,clock=()=>new Date(),pause=sleep}:{url:string;secret:string;fetcher?:typeof fetch;clock?:()=>Date;pause?:(ms:number)=>Promise<void>}){
 validateDailyBundle(value,clock());const {batches}=value as {batches:IntakeBatch[]};
 return sendExternal(batches,{url,secret,clock,...budget(fetcher,pause,dailyBounds.submissionMs)});
}
