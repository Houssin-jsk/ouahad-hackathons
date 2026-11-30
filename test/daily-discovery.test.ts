import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,mkdir,writeFile,unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {verificationFixture,at,url} from './helpers/verification.ts';
import {collectDaily,sendDaily,validateDailyBundle} from '../src/discovery/daily.ts';
import {dailySources,dailyCron,dailyBounds} from '../src/discovery/daily-profile.ts';
import {collectionSources} from '../src/discovery/collector.ts';
import {dailyCandidates} from '../src/verification/daily-selection.ts';
import {runVerification} from '../src/verification/client.ts';
import {claimSchema} from '../src/verification/contract.ts';
import {evidenceStatement} from '../src/discovery/evidence-write.ts';
import {listenCatalog} from '../src/web/server.ts';
import {authConfig} from '../src/private/auth-config.ts';
import {newSession} from '../src/private/session.ts';
import {measuredDatabase} from '../src/automation/measure.ts';
import {publicCatalog} from '../src/catalog-read.ts';

const now=new Date('2026-11-30T12:00:00Z'),later=new Date('2026-12-01T12:00:00Z'),pause=async()=>{};
async function publicResponses(){
 const html=await readFile('test/fixtures/discovery21/hcp-tanger.html','utf8');
 const fetcher:typeof fetch=async input=>{const u=String(input);if(u.endsWith('/robots.txt'))return new Response('User-agent: *\nAllow: /');
  if(u.includes('emi.ac.ma'))return new Response('Unavailable',{status:503});
  if(u.includes('hcp.ma'))return new Response(html);
  return new Response('<main>No matching announcements</main>');};
 return fetcher;
}

test('one local daily E2E: collector → HMAC HTTP intake → verification → owner Desk; no publications or notifications',async t=>{
 const r=await verificationFixture();t.after(r.close);const intakeKey=randomBytes(32).toString('hex'),meter=measuredDatabase(r.db);
 const env={AUTH_MODE:'google',GOOGLE_CLIENT_ID:'synthetic',GOOGLE_CLIENT_SECRET:'synthetic',DISCOVERY_INTAKE_ENABLED:'true',DISCOVERY_INTAKE_ALLOW_RECORDED:'true',DISCOVERY_INTAKE_SECRET:intakeKey,VERIFICATION_RUNNER_ENABLED:'true',VERIFICATION_RUNNER_SECRET:r.secret};
 const previous=process.env.NODE_ENV;process.env.NODE_ENV='development';
 let app;try{app=await listenCatalog(meter.db,{port:0,now:()=>now,authEnvironment:env,discovery:{owners:['usr_verification_owner'],verification:true,automation:{publicationAvailable:false,notificationLiveAvailable:false}}});}finally{if(previous===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=previous;}t.after(app.close);
 const apiCosts:{route:string;calls:number}[]=[];
 const api:typeof fetch=async(input,init)=>{const before=meter.metrics.calls,response=await fetch(input,init);apiCosts.push({route:new URL(String(input)).pathname,calls:meter.metrics.calls-before});return response;};
 const privateBefore=await r.db.prepare('SELECT snapshot FROM private_entries WHERE id=?').bind('private-sentinel').first('snapshot');
 const report=await collectDaily({runId:'daily-e2e',fetcher:await publicResponses(),clock:()=>now,pause,mode:'recorded'});
 assert.equal(report.results.length,3);assert.equal(report.results.find(s=>s.source==='emi-news')!.outcome,'failed');
 assert.equal(report.results.find(s=>s.source==='add-news')!.candidates,0);assert.equal(report.results.find(s=>s.source==='hcp-tanger')!.candidates,1);
 validateDailyBundle(report,now);
 const sendOptions={url:app.url+'/api/discovery/intake',secret:intakeKey,fetcher:api,clock:()=>now,pause};
 assert.deepEqual(await sendDaily(report,sendOptions),{accepted:3,replayed:0});
 assert.deepEqual(await sendDaily(report,sendOptions),{accepted:3,replayed:3});
 assert.equal(await r.db.prepare("SELECT outcome FROM sync_source_runs WHERE source='emi-news'").first('outcome'),'failed');
 assert.equal(await r.db.prepare("SELECT outcome FROM sync_source_runs WHERE source='add-news'").first('outcome'),'success');
 const evidence=(await r.db.prepare("SELECT * FROM source_evidence WHERE source='hcp-tanger' AND external_id LIKE '%a804.html'").all<any>()).results[0];assert.ok(evidence);
 const facts=JSON.parse(evidence.observation);assert.equal(facts.registrationDeadline,undefined);assert.deepEqual(facts.moroccoEligibility,{status:'unknown'});
 const candidateId='e-'+await r.db.prepare("SELECT id FROM discovery_evidence WHERE source='hcp-tanger' AND external_id=?").bind(evidence.external_id).first('id');
 await r.db.prepare("INSERT INTO automation_rechecks VALUES(?,'usr_verification_owner',?,'pending')").bind(candidateId,new Date(now.getTime()-1000).toISOString()).run();
 // Reconstructed fixture uses the saved official title/cutoff documented in
 // docs/phase2-3-verification.md. This is NOT another live source verification.
 const primary=`<main><h1>${facts.title}</h1><p>Application deadline: 2026-10-30</p></main>`;
 let sourceCalls=0;const source:typeof fetch=async input=>{sourceCalls++;return new Response(String(input).endsWith('/robots.txt')?'User-agent: *\nAllow: /':primary);};
 const checkpoint=join(await mkdtemp(join(tmpdir(),'daily-e2e-')),'checkpoint.json');
 const options={origin:app.url,secret:r.secret,runId:'daily-verify',limit:1,daily:true,submit:true,checkpoint,apiFetch:api,sourceFetch:source,clock:()=>now,pause};
 const verified=await runVerification(options);assert.equal(verified.accepted,1);assert.equal(verified.results[0]!.url,facts.eventUrl);assert.equal(verified.results[0]!.stop,'closed_or_historical');
 assert.equal(await r.db.prepare('SELECT state FROM automation_rechecks WHERE candidate_id=?').bind(candidateId).first('state'),'completed');
 assert.equal(verified.results[0]!.summary.registration,'closed');assert.equal(verified.results[0]!.summary.publication.allowed,false);assert.ok(verified.results[0]!.summary.missing.length>0);
 const beforeCalls=sourceCalls,replay=await runVerification(options);assert.equal(sourceCalls,beforeCalls);assert.equal(replay.externalRequests,0);assert.equal(replay.results[0]!.response.replay,true);
 assert.equal(await r.db.prepare('SELECT count(*) AS n FROM verification_runner_results').first('n'),1);
 const config=authConfig(env,true,app.url);assert.equal(config.mode,'google');if(config.mode!=='google')throw Error();
 const owner=await newSession(r.db,'usr_verification_owner',now,null,config.policy),other=await newSession(r.db,'usr_other',now,null,config.policy);
 const path=app.url+'/admin/discovery/candidates/'+verified.results[0]!.candidateId;
 const page=await fetch(path,{headers:{Cookie:owner.setCookie.split(';')[0]!}});assert.equal(page.status,200);const html=await page.text();assert.ok(html.includes(facts.title));assert.ok(html.includes(facts.eventUrl));assert.match(html,/Autonomous verification/);assert.ok(html.includes('2026-10-30'));
 assert.equal((await fetch(path,{headers:{Cookie:other.setCookie.split(';')[0]!}})).status,403);
 const pending=await dailyCandidates(r.db,later,4);assert.ok(!pending.some(c=>c.candidate_id===verified.results[0]!.candidateId),'Unchanged expired candidate is not retried tomorrow');
 for(const table of ['editions','automation_publications','publication_notifications','publication_notification_outbox','email_deliveries'])assert.equal(await r.db.prepare(`SELECT count(*) AS n FROM ${table}`).first('n'),0,table);
 assert.equal(await r.db.prepare('SELECT snapshot FROM private_entries WHERE id=?').bind('private-sentinel').first('snapshot'),privateBefore);
 assert.equal((await publicCatalog(r.db,'all',{now})).length,0);assert.equal(await r.db.prepare('SELECT enabled FROM automation_control').first('enabled'),0);assert.equal(await r.db.prepare('SELECT emergency_stop FROM automation_control').first('emergency_stop'),1);
 assert.equal((await r.db.prepare('PRAGMA foreign_key_check').all()).results.length,0);assert.ok(Math.max(...apiCosts.map(x=>x.calls))<35);
 console.log(JSON.stringify({type:'daily-local-e2e',liveSourceRetrieval:false,collection:report.results,externalRequests:report.metrics.requests+verified.externalRequests,accepted:verified.accepted,replayRequests:replay.externalRequests,apiCosts,d1:meter.metrics,publications:0,emails:0}));
});

test('daily selection prioritizes new/material changes, ignores index hash churn, bounds refreshes and honors owner rechecks',async t=>{
 const r=await verificationFixture();t.after(r.close);
 const remember=async(id:string,checked:string,stop='complete',registration='unverified')=>{const job='history-'+id,number=Number(id.slice(2));await r.db.batch([
  r.db.prepare('INSERT INTO verification_runner_jobs VALUES(?,?,?,?,?)').bind(job,job,checked,checked,'[]'),
  r.db.prepare('INSERT INTO verification_runner_results VALUES(?,?,?,?,?,?,?,?)').bind(job,job,id,number,job,checked,'needs-review',JSON.stringify({stop,registration})),
 ]);};
 await remember(r.id,at.toISOString(),'closed_or_historical','closed');assert.deepEqual(await dailyCandidates(r.db,now,4),[]);
 const original=JSON.parse((await r.db.prepare('SELECT observation FROM source_evidence').first<string>('observation'))!);
 const update=async(fields:object,when=now)=>{await evidenceStatement(r.db,{source:'hcp-tanger',externalId:'one',feedUrl:'https://www.hcp.ma/region-tanger/search/datathon/',checkedAt:when.toISOString(),fields},null,null).run();return 'e-'+await r.db.prepare('SELECT max(id) AS n FROM discovery_evidence').first('n');};
 const hashOnly=await update({...original,retrieval:{sha256:'different index hash',bytes:999}});assert.notEqual(hashOnly,r.id);assert.deepEqual(await dailyCandidates(r.db,now,4),[]);
 const changed=await update({...original,title:original.title+' updated',retrieval:{sha256:'another index hash'}});assert.equal((await dailyCandidates(r.db,now,4))[0]?.candidate_id,changed);
 await remember(changed,now.toISOString(),'closed_or_historical','closed');assert.deepEqual(await dailyCandidates(r.db,later,4),[]);
 await r.db.prepare("INSERT INTO automation_rechecks VALUES(?,'usr_verification_owner',?,'pending')").bind(changed,new Date(now.getTime()+1000).toISOString()).run();assert.equal((await dailyCandidates(r.db,later,4))[0]?.candidate_id,changed);
 await r.db.prepare("UPDATE automation_rechecks SET state='completed'").run();
 const unresolved=await r.add('unresolved',url+'-unknown');await remember(unresolved,at.toISOString());
 const failed=await r.add('failed',url+'-unavailable');await remember(failed,at.toISOString(),'unavailable');
 const open=await r.add('open',url+'-open');await remember(open,'2026-11-29T12:10:00.000Z','complete','open');
 const fresh=await r.add('fresh',url+'-new');
 const unsafe=await r.add('unaudited','https://unapproved.example/test');
 const rows=await dailyCandidates(r.db,now,4);assert.equal(rows[0]?.candidate_id,fresh);assert.ok(rows.some(c=>c.candidate_id===failed));assert.ok(rows.some(c=>c.candidate_id===open),'A slightly earlier start today still refreshes yesterday’s open result');assert.ok(!rows.some(c=>c.candidate_id===unresolved||c.candidate_id===unsafe));
 assert.ok((await dailyCandidates(r.db,new Date('2026-12-06T12:00:00Z'),4)).some(c=>c.candidate_id===unresolved));
 assert.throws(()=>claimSchema.parse({version:1,runId:'mixed',selection:'daily',candidateIds:[fresh]}));
});

test('daily profile caps output, excludes Worker-owned sources and ETHGlobal, and keeps all recurring triggers inactive',async()=>{
 assert.equal(dailyCron,'17 7 * * *');assert.deepEqual(dailySources(),['emi-news','add-news','hcp-tanger']);
 assert.ok(collectionSources(dailySources()).every(s=>s.maxBytes<=524288&&s.requestBudget<=4));
 const r=await collectDaily({runId:'daily-cap',clock:()=>now,pause,mode:'recorded',fetcher:async input=>new Response(String(input).endsWith('/robots.txt')?'User-agent: *\nAllow: /':Array.from({length:20},(_,i)=>`<a href="https://www.hcp.ma/region-tanger/event-${i}">Datathon fixture ${i}</a>`).join(''))});
 assert.equal(r.results.find(s=>s.source==='hcp-tanger')!.candidates,8);assert.equal(r.results.find(s=>s.source==='hcp-tanger')!.omitted,12);assert.ok(r.batches.length<=dailyBounds.batches);validateDailyBundle(r,now);
 assert.throws(()=>validateDailyBundle({...r,batches:r.batches.filter(b=>b.source!=='emi-news')},now));
 const workflow=await readFile('.github/workflows/external-collector-dry-run.yml','utf8');assert.doesNotMatch(workflow,/^\s+(?:schedule|cron):/m);assert.match(workflow,/needs: daily-discover/);assert.match(workflow,/DAILY_DISCOVERY_ENABLED == 'true'/);assert.match(workflow,/github.ref == 'refs\/heads\/main'/);assert.match(workflow,/environment: discovery-daily-verification/);assert.match(workflow,/--profile daily/);assert.match(workflow,/--daily --run-id/);assert.match(workflow,/--allow-partial/);assert.match(workflow,/--allow-empty/);
 for(const job of ['daily-discover','daily-verify'])assert.ok(workflow.includes(job+':'));
});

test('daily reports accept an empty verified queue and partial source failure without weakening manual acceptance',async()=>{
 const cwd=await mkdtemp(join(tmpdir(),'daily-reports-')),exec=promisify(execFile);
 const v=join(cwd,'.local/verification'),d=join(cwd,'.local/discovery-external');await mkdir(v,{recursive:true});await mkdir(d,{recursive:true});
 const empty={runId:'empty',mode:'verification-to-owner-review',assigned:0,completed:0,accepted:0,partial:false,externalRequests:0,results:[]};
 for(const name of ['report','replay'])await writeFile(join(v,name+'.json'),JSON.stringify(empty));
 const script=resolve('scripts/report-verification.ts');await exec(process.execPath,[script,'--require-submitted-replay','--allow-empty'],{cwd});
 await assert.rejects(()=>exec(process.execPath,[script,'--require-submitted-replay'],{cwd}));
 await writeFile(join(v,'report.json'),JSON.stringify({...empty,partial:true}));await assert.rejects(()=>exec(process.execPath,[script,'--require-submitted-replay','--allow-empty'],{cwd}));
 const bundle=await collectDaily({runId:'report-partial',fetcher:await publicResponses(),pause,mode:'recorded'});await writeFile(join(d,'bundle.json'),JSON.stringify(bundle));
 const collection=resolve('scripts/report-collection.ts');await assert.rejects(()=>exec(process.execPath,[collection],{cwd}));
 await unlink(join(d,'public-report.json'));await exec(process.execPath,[collection,'--allow-partial'],{cwd});
 const report=JSON.parse(await readFile(join(d,'public-report.json'),'utf8'));assert.equal(report.summary.sourcesFailed,1);assert.equal(report.summary.sourcesSuccessful,2);
});
