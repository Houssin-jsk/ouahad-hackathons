// Isolated hosted rehearsal: existing APIs/native local D1, real public sources.
// No production URLs for writes, provider credentials, persistent DB or email.
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openLocalD1,migrate} from '../src/local-d1.ts';
import {measuredDatabase} from '../src/automation/measure.ts';
import {collectDaily,sendDaily,validateDailyBundle} from '../src/discovery/daily.ts';
import {runVerification} from '../src/verification/client.ts';
import {listenCatalog} from '../src/web/server.ts';
import {newSession} from '../src/private/session.ts';
import {publicCatalog} from '../src/catalog-read.ts';

export async function rehearseDaily({collectionFetch,verificationFetch,pause,runId=randomUUID()}:{collectionFetch?:typeof fetch;verificationFetch?:typeof fetch;pause?:(ms:number)=>Promise<void>;runId?:string}={}){
 const started=Date.now(),r=await openLocalD1(false);let app:Awaited<ReturnType<typeof listenCatalog>>|undefined;
 try{
  await migrate(r.db);const measured=measuredDatabase(r.db),costs:{route:string;calls:number}[]=[];
  const intakeKey=randomBytes(32).toString('hex'),verificationKey=randomBytes(32).toString('hex');
  const old=process.env.NODE_ENV;process.env.NODE_ENV='development';
  try{app=await listenCatalog(measured.db,{port:0,authEnvironment:{AUTH_MODE:'demo',DISCOVERY_INTAKE_ENABLED:'true',DISCOVERY_INTAKE_SECRET:intakeKey,DISCOVERY_INTAKE_ALLOW_RECORDED:collectionFetch?'true':'false',VERIFICATION_RUNNER_ENABLED:'true',VERIFICATION_RUNNER_SECRET:verificationKey},discovery:{owners:['dev-aya'],verification:true,automation:{publicationAvailable:false,notificationLiveAvailable:false}}});}finally{if(old===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=old;}
  const origin=app.url;assert.equal(new URL(origin).hostname,'127.0.0.1');
  const api:typeof fetch=async(input,init)=>{assert.equal(new URL(String(input)).origin,origin,'All authenticated writes stay on loopback');const before=measured.metrics.calls,response=await fetch(input,init);costs.push({route:new URL(String(input)).pathname,calls:measured.metrics.calls-before});return response;};
  const unauthenticated={intake:(await fetch(origin+'/api/discovery/intake',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,verification:(await fetch(origin+'/api/discovery/verification/claim',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status};
  assert.deepEqual(unauthenticated,{intake:401,verification:401});
  const collected=await collectDaily({runId,...collectionFetch?{fetcher:collectionFetch,mode:'recorded' as const}:{},...pause?{pause}:{}}),quality=validateDailyBundle(collected);
  const options={url:origin+'/api/discovery/intake',secret:intakeKey,fetcher:api,...pause?{pause}:{}};
  const receipts=await sendDaily(collected,options),replayed=await sendDaily(collected,options);
  assert.equal(replayed.replayed,collected.batches.length);
  assert.equal(await r.db.prepare('SELECT count(*) AS n FROM source_evidence').first('n'),quality.summary.distinctCandidateIdentities);
  for(const s of quality.sources)assert.equal(await r.db.prepare('SELECT outcome FROM sync_source_runs WHERE source=?').bind(s.source).first('outcome'),s.outcome);
  const folder=await mkdtemp(join(tmpdir(),'daily-hosted-')),verificationOptions={origin,secret:verificationKey,runId:'v_'+runId,limit:4,daily:true,submit:true,checkpoint:join(folder,'checkpoint.json'),apiFetch:api,...verificationFetch?{sourceFetch:verificationFetch}:{},...pause?{pause}:{}};
  const verified=await runVerification(verificationOptions),repeat=await runVerification(verificationOptions);
  assert.equal(verified.partial,false);assert.equal(verified.accepted,verified.assigned);assert.equal(repeat.accepted,verified.accepted);assert.equal(repeat.externalRequests,0);assert.ok(repeat.results.every(r=>r.response?.replay));
  assert.equal(await r.db.prepare('SELECT count(*) AS n FROM verification_runner_results').first('n'),verified.accepted);
  const owner=await newSession(r.db,'dev-aya',new Date()),headers={Cookie:owner.setCookie.split(';')[0]!};
  const inbox=await fetch(origin+'/admin/discovery/inbox',{headers});assert.equal(inbox.status,200);
  for(const result of verified.results){const response=await fetch(origin+'/admin/discovery/candidates/'+result.candidateId,{headers}),html=await response.text();assert.equal(response.status,200);assert.ok(html.includes(result.url));assert.match(html,/Autonomous verification/);}
  const zeroTables=['editions','private_entries','automation_publications','publication_notifications','publication_notification_outbox','email_deliveries'],counts:Record<string,number>={};for(const table of zeroTables){counts[table]=await r.db.prepare(`SELECT count(*) AS n FROM ${table}`).first<number>('n')??-1;assert.equal(counts[table],0);}
  assert.equal((await publicCatalog(r.db,'all')).length,0);assert.equal(await r.db.prepare('SELECT enabled FROM automation_control').first('enabled'),0);assert.equal(await r.db.prepare('SELECT emergency_stop FROM automation_control').first('emergency_stop'),1);assert.ok(costs.every(c=>c.calls<35));assert.equal((await r.db.prepare('PRAGMA foreign_key_check').all()).results.length,0);
  return {version:1,destination:'runner-local-isolated-D1',sourceMode:collectionFetch?'recorded-test':'live-public',runId,durationMs:Date.now()-started,sources:collected.results,collection:quality.summary,opportunities:quality.candidates.map(c=>({source:c.source,title:c.title,url:c.eventUrl,indexUrl:c.sourceUrl,registration:'unknown',deadline:'unknown',moroccoEligibility:'unknown'})),receipts,replayed,verification:{assigned:verified.assigned,accepted:verified.accepted,requests:verified.externalRequests,bytes:verified.externalBytes,replayRequests:repeat.externalRequests,replayed:repeat.results.filter(r=>r.response?.replay).length,outcomes:verified.results.map(r=>({source:r.source,url:r.url,outcome:r.summary.outcome,stop:r.stop,registration:r.summary.registration,confirmed:r.summary.confirmed,missing:r.summary.missing,conflicts:r.summary.conflicts,reasons:r.summary.reasons,documents:r.summary.documents,requests:r.metrics.requests}))},unauthenticated,deskRendered:true,d1:{...measured.metrics,maximumCallsPerRequest:Math.max(...costs.map(c=>c.calls))},unchangedEmptyTables:counts,productionAccess:false,publication:false,email:false,AI:false};
 }finally{if(app)await app.close();await r.close();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const folder='.local/daily-hosted';await mkdir(folder,{recursive:true});
 try{
  if(process.argv.slice(2).join(' ')!=='--live'||process.env.GITHUB_ACTIONS!=='true')throw Error('Explicit GitHub-hosted live rehearsal required');
  if(['DISCOVERY_INTAKE_SECRET','VERIFICATION_RUNNER_SECRET','CLOUDFLARE_API_TOKEN','RESEND_API_KEY','GOOGLE_CLIENT_SECRET'].some(k=>process.env[k]))throw Error('Production credentials must not be present');
  const report=await rehearseDaily({runId:'ghr_'+process.env.GITHUB_RUN_ID+'_'+process.env.GITHUB_RUN_ATTEMPT});
  await writeFile(join(folder,'aggregate.json'),JSON.stringify(report,null,2),{flag:'wx',mode:0o600});
  console.log(JSON.stringify(report));
  if(!report.collection.sourcesSuccessful||!report.verification.accepted)process.exitCode=1;
 }catch{await writeFile(join(folder,'failure.json'),JSON.stringify({status:'failed',productionAccess:false,publication:false,email:false,AI:false}),{flag:'wx',mode:0o600});console.error('Hosted rehearsal failed. No credentials or private payloads were logged. Inspect the aggregate if available.');process.exitCode=1;}
}
