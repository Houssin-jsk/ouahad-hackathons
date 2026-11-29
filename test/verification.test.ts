import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {verificationFixture,at,url,title,fixtureFetch,fixtureHtml} from './helpers/verification.ts';
import {verificationApi,verificationConfig} from '../src/verification/api.ts';
import {verificationBase,limits,type Assignment} from '../src/verification/contract.ts';
import {runVerification} from '../src/verification/client.ts';
import {verifyCandidate,officialLinks} from '../src/verification/runner.ts';
import {documentProof} from '../src/automation/collect-verification.ts';
import {evaluateBundle} from '../src/verification/evaluate.ts';
import {isPublicAddress} from '../src/verification/public-fetch.ts';
import {publicCatalog} from '../src/catalog-read.ts';
import {measuredDatabase} from '../src/automation/measure.ts';
const claim={version:1,runId:'verification-test',limit:1};
async function assigned(r:Awaited<ReturnType<typeof verificationFixture>>){return (await(await r.call('claim',claim)).json() as {candidates:Assignment[]}).candidates[0]!;}

test('verification API rejects unauthorized, expired, oversized, wrongly scoped and malformed requests; exports no private data',async t=>{
 const r=await verificationFixture();t.after(r.close);
 assert.equal(verificationConfig({VERIFICATION_RUNNER_ENABLED:'true',VERIFICATION_RUNNER_SECRET:r.secret,DISCOVERY_INTAKE_SECRET:r.secret}),null);
 assert.equal((await verificationApi(r.request('claim',claim),r.db,null,at)).status,404);
 assert.equal((await verificationApi(r.request('claim',claim,at,randomBytes(32).toString('hex')),r.db,{secret:r.secret},at)).status,401);
 assert.equal((await verificationApi(r.request('claim',claim,new Date(at.getTime()-301000)),r.db,{secret:r.secret},at)).status,401);
 const large=r.request('claim',{...claim,pad:'x'.repeat(limits.bytes)});assert.equal((await verificationApi(large,r.db,{secret:r.secret},at)).status,413);
 assert.equal((await r.call('claim',{...claim,publish:true})).status,400);
 const response=await r.call('claim',claim);assert.equal(response.status,200);const body=await response.text();assert.ok(!/PRIVATE_|usr_other|csrf|session|assessment|actor_user_id/.test(body));const payload=JSON.parse(body);assert.equal(payload.candidates.length,1);
 assert.equal((await r.call('claim',{...claim,limit:2})).status,409);
 assert.equal((await r.call('claim',{...claim,runId:'another'})).status,429);
 const wrong=r.request('claim',claim);const swapped=new Request('https://catalog.example'+verificationBase+'/results',wrong);assert.equal((await verificationApi(swapped,r.db,{secret:r.secret},at)).status,401);
});

test('Node runner → authenticated HTTP intake → D1 records is resumable, concurrently idempotent and never publishes or notifies',async t=>{
 const r=await verificationFixture();t.after(r.close);const checkpoint=join(await mkdtemp(join(tmpdir(),'verification-test-')),'checkpoint.json');let sourceCalls=0;
 const source:typeof fetch=async(input,init)=>{sourceCalls++;return fixtureFetch(input,init);};
 const meter=measuredDatabase(r.db),costs:number[]=[];let lostAcknowledgement=false;
 const api:typeof fetch=async(input,init)=>{const before=meter.metrics.calls,response=await verificationApi(new Request(String(input),init),meter.db,{secret:r.secret},at);costs.push(meter.metrics.calls-before);if(String(input).endsWith('/results')&&!lostAcknowledgement){lostAcknowledgement=true;throw Error('Simulated acknowledgement lost after commit');}return response;};
 const options={origin:'https://catalog.example',secret:r.secret,runId:claim.runId,limit:1,submit:true,checkpoint,apiFetch:api,sourceFetch:source,clock:()=>at,pause:async()=>{}};
 const report=await runVerification(options);assert.equal(report.completed,1);assert.equal(report.externalRequests,4,'robots + primary + registration + rules');assert.equal(report.results[0]!.stop,'complete');
 const stored=await r.db.prepare('SELECT summary FROM verification_runner_results').first<string>('summary');assert.equal(JSON.parse(stored!).outcome,'facts-verified');assert.equal(JSON.parse(stored!).publication.allowed,false);
 const priorCalls=sourceCalls;const repeat=await runVerification(options);assert.equal(sourceCalls,priorCalls);assert.equal((repeat.results[0]!.response as any).replay,true);
 const payload=JSON.parse(await readFile(checkpoint,'utf8')).submissions[r.id];const concurrent=await Promise.all([r.call('results',payload),r.call('results',payload)]);assert.ok(concurrent.every(x=>x.status===200));assert.equal(await r.db.prepare('SELECT count(*) AS n FROM verification_runner_results').first('n'),1);
 assert.equal((await r.call('results',{...payload,stop:'unavailable'})).status,409);
 assert.equal(await r.db.prepare('SELECT count(*) AS n FROM automation_documents').first('n'),3);
 for(const table of ['editions','owner_actions','publication_notifications','publication_notification_outbox','email_deliveries','automation_publications'])assert.equal(await r.db.prepare(`SELECT count(*) AS n FROM ${table}`).first('n'),0,table);
 assert.equal(await r.db.prepare('SELECT enabled FROM automation_control').first('enabled'),0);assert.equal(await r.db.prepare('SELECT emergency_stop FROM automation_control').first('emergency_stop'),1);assert.equal(await r.db.prepare('SELECT notifications_enabled FROM automation_control').first('notifications_enabled'),1);assert.equal(await r.db.prepare('SELECT count(*) AS n FROM private_entries').first('n'),1);assert.equal((await publicCatalog(r.db,'all',{now:at})).length,0);
 assert.ok(Math.max(...costs)<35);console.log(JSON.stringify({type:'local-verification-api-cost',perRequestCalls:costs,...meter.metrics}));
 const {evidenceStatement}=await import('../src/discovery/evidence-write.ts'),{deskCandidate}=await import('../src/discovery/read.ts'),{verificationPanel}=await import('../src/web/verification-view.ts');
 await evidenceStatement(r.db,{source:'hcp-tanger',externalId:'one',feedUrl:'https://www.hcp.ma/region-tanger/search/datathon/',checkedAt:new Date(at.getTime()+1000).toISOString(),fields:{title:title+' changed',eventUrl:url,category:'morocco',registrationStatus:'unknown',format:'unknown',moroccoEligibility:{status:'unknown'}}},null,null).run();
 const next='e-'+await r.db.prepare('SELECT max(id) AS n FROM discovery_evidence').first('n'),current=(await deskCandidate(r.db,next))!,panel=await verificationPanel(r.db,next,'en',current,new Date(at.getTime()+2000));assert.match(panel,/Refresh required/);assert.match(panel,/Needs review/);assert.ok(panel.includes('Synthetic organizer'),'Source identity history survives a new evidence/candidate ID');
});

test('concurrent claims serialize; owner changes, unassigned results, recorded evidence and forged supporting URLs fail closed',async t=>{
 const r=await verificationFixture();t.after(r.close);
 const results=await Promise.all([r.call('claim',claim),r.call('claim',claim)]);assert.ok(results.every(x=>x.status===200));const a=(await results[0]!.json() as any).candidates[0] as Assignment;
 const verified=await verifyCandidate(a,{fetcher:fixtureFetch,clock:()=>at,pause:async()=>{}}),payload={version:1,runId:claim.runId,candidateId:a.id,fingerprint:a.fingerprint,documents:verified.documents,stop:verified.stop,metrics:verified.metrics};
 assert.equal((await r.call('results',{...payload,candidateId:'e-99999'})).status,403);
 const recorded=structuredClone(payload);recorded.documents[0]!.mode='recorded';assert.equal((await r.call('results',recorded)).status,400);
 const forged=structuredClone(payload);forged.documents[1]!.url='https://127.0.0.1/admin';assert.equal((await r.call('results',forged)).status,400);
 const unlinked=structuredClone(payload);unlinked.documents[1]!.url=new URL('/unlinked',url).href;assert.equal((await r.call('results',unlinked)).status,400);
 await r.db.prepare("UPDATE discovery_reviews SET version=version+1,state='rejected' WHERE candidate_id=?").bind(a.id).run();assert.equal((await r.call('results',payload)).status,409);assert.equal(await r.db.prepare('SELECT count(*) AS n FROM verification_runner_results').first('n'),0);
});

test('official rules are examined before a recommendation; conflicts, missing fees and date-only final days remain Needs review',async t=>{
 const r=await verificationFixture();t.after(r.close);const a=await assigned(r);
 const conflict:typeof fetch=async input=>new Response(String(input).endsWith('/robots.txt')?'User-agent: *\nAllow: /':String(input).endsWith('/rules')?fixtureHtml('rules','Round 2 fee: US$10 per team outside India'):fixtureHtml(String(input).endsWith('/register')?'register':'primary'));
 const v=await verifyCandidate(a,{fetcher:conflict,clock:()=>at,pause:async()=>{}});assert.equal(v.documents.length,3);assert.equal(v.summary.outcome,'needs-review');assert.ok(v.summary.conflicts.includes('fee_free_vs_paid_conflict'));assert.equal(v.stop,'conflict');
 const primary=documentProof(fixtureHtml(),url,at.toISOString());assert.ok(evaluateBundle(a,[primary],at).reasons.includes('additional_official_evidence_unchecked'));
 const full=await verifyCandidate(a,{fetcher:fixtureFetch,clock:()=>at,pause:async()=>{}});const last=evaluateBundle(a,full.documents,new Date('2026-12-24T11:00:00Z'));assert.equal(last.precision.application,'date-only');assert.equal(last.registration,'unverified');assert.ok(last.reasons.includes('final_day_open_unverified'));
 const noFee=structuredClone(full.documents);for(const p of noFee){p.text=p.text.replace(/All rounds are free/g,'');p.ruleExcerpts=p.ruleExcerpts?.map(q=>q.replace(/All rounds are free/g,'No fee claim here'));}assert.ok(evaluateBundle(a,noFee,at).reasons.includes('mandatory_fees_unverified'));
 const finished=structuredClone(full.documents);finished[0]!.event!.end='2026-11-20';assert.equal(evaluateBundle(a,finished,at).registration,'unverified');
});

test('source restrictions, redirects, byte budgets, transient retries and unapproved origins are bounded',async t=>{
 const r=await verificationFixture();t.after(r.close);const a=await assigned(r);let calls=0;
 const denied=await verifyCandidate(a,{clock:()=>at,fetcher:async()=>{calls++;return new Response('User-agent: *\nDisallow: /');},pause:async()=>{}});assert.equal(calls,1);assert.equal(denied.stop,'access_restricted');
 calls=0;const skip=await verifyCandidate({...a,eventUrl:'https://127.0.0.1',source:'hack-club'},{clock:()=>at,fetcher:async()=>{calls++;throw Error();}});assert.equal(calls,0);assert.equal(skip.stop,'unaudited_primary_origin');
 const redirect=await verifyCandidate(a,{clock:()=>at,fetcher:async()=>new Response('',{status:302,headers:{location:'http://169.254.169.254/'}}),pause:async()=>{}});assert.equal(redirect.documents.length,0);
 const oversized=await verifyCandidate(a,{clock:()=>at,fetcher:async input=>new Response(String(input).endsWith('/robots.txt')?'User-agent: *\nAllow: /':'x'.repeat(limits.documentBytes+1)),pause:async()=>{}});assert.equal(oversized.stop,'budget_exhausted');assert.ok(oversized.metrics.requests<=6);
 let failures=0;const retry=await verifyCandidate(a,{clock:()=>at,fetcher:async(input,init)=>!String(input).endsWith('/robots.txt')&&failures++===0?new Response('',{status:503}):fixtureFetch(input,init),pause:async()=>{}});assert.equal(retry.summary.outcome,'facts-verified');assert.equal(retry.metrics.requests,5);
 const links=officialLinks(`<main><h1>Rules</h1><a href="https://127.0.0.1/">Rules</a><a href="http://169.254.169.254/">Register now</a><a href="${url}/rules">Rules</a></main>`,url);assert.equal(links.links.length,1);assert.ok(links.issues.includes('unapproved_official_evidence_link'));
 for(const address of ['127.0.0.1','10.0.0.1','169.254.169.254','172.16.0.1','192.168.1.1','100.64.0.1','::1','fc00::1','fe80::1','::ffff:127.0.0.1','2001:db8::1'])assert.equal(isPublicAddress(address),false,address);assert.equal(isPublicAddress('1.1.1.1'),true);assert.equal(isPublicAddress('2606:4700:4700::1111'),true);
});

test('a failed first source persists Needs review; interrupted multi-candidate work resumes from its checkpoint',async t=>{
 const r=await verificationFixture();t.after(r.close);const second=await r.add('second',url+'-second'),folder=await mkdtemp(join(tmpdir(),'verification-recovery-')),checkpoint=join(folder,'checkpoint.json');
 const stableApi:typeof fetch=(input,init)=>verificationApi(new Request(String(input),init),r.db,{secret:r.secret},at);
 let sourceCalls=0;const source:typeof fetch=async input=>{sourceCalls++;const u=String(input);return new Response(u.endsWith('/robots.txt')?'User-agent: *\nAllow: /':u===url?'Denied':fixtureHtml(u.endsWith('/register')?'register':u.endsWith('/rules')?'rules':'primary').replaceAll(title,title+' second'),{status:u===url?403:200});};
 const crashApi:typeof fetch=async(input,init)=>{const response=await stableApi(input,init);if(String(input).endsWith('/results'))throw Error('Simulated interruption after persisted result');return response;};
 const options={origin:'https://catalog.example',secret:r.secret,runId:'recovery',limit:2,candidateIds:[r.id,second],submit:true,checkpoint,sourceFetch:source,clock:()=>at,pause:async()=>{}};
 await assert.rejects(()=>runVerification({...options,apiFetch:crashApi}));const calls=sourceCalls;
 const result=await runVerification({...options,apiFetch:stableApi});assert.equal(result.completed,2);assert.equal((result.results[0]!.response as any).replay,true);assert.equal(result.results[0]!.stop,'access_restricted');assert.equal((result.results[1]!.response as any).summary.outcome,'facts-verified');assert.ok(sourceCalls>calls);
 assert.equal(await r.db.prepare('SELECT count(*) AS n FROM verification_runner_results').first('n'),2);assert.equal(await r.db.prepare('SELECT count(*) AS n FROM publication_notifications').first('n'),0);
});

test('recorded real Water4Future evidence is a duplicate of its genuine Phase 1 catalog record, without any publication',async t=>{
 let report:any;try{const {readdir}=await import('node:fs/promises');const dirs=(await readdir('.local/verification')).filter(x=>x.startsWith('real-verification-')).sort();report=JSON.parse(await readFile('.local/verification/'+dirs.at(-1)+'/evaluation.json','utf8'));}catch{t.skip('Optional saved real-evidence evaluation is absent');return;}
 const {phase1Sources}=await import('../src/phase1-seed.ts'),{normalize}=await import('../src/model.ts'),{proposal}=await import('../src/catalog-write.ts'),{matches}=await import('../src/discovery/read.ts');
 const r=await verificationFixture();t.after(r.close);const real=report.results.find((x:any)=>x.source==='uca-rss');
 let record;for(const source of await phase1Sources()){const batch=await source.load();record=batch.records.find(x=>x.eventUrl===real.url);if(record)break;}assert.ok(record,'Use the actual recorded Phase 1 edition, not invented duplicate metadata');
 const row=normalize(record,at.toISOString());await r.db.batch(proposal(r.db,row,at.toISOString(),true,null));const found=await matches(r.db,{title:real.title,eventUrl:real.url},null,{source:'uca-rss',externalId:real.url});assert.ok(found.some(x=>x.id===row.id&&x.reason==='same-official-url'));assert.equal((await publicCatalog(r.db,'all',{now:at})).length,0);
 console.log(JSON.stringify({type:'recorded-real-duplicate',url:real.url,actualPhase1Edition:row.id,duplicate:true,liveRetrieval:false,publication:false}));
});

test('a candidate rejected by the owner during collection cannot block other assigned candidates or be resurrected',async t=>{
 const r=await verificationFixture();t.after(r.close);const second=await r.add('second',url+'-second'),checkpoint=join(await mkdtemp(join(tmpdir(),'verification-owner-race-')),'checkpoint.json');let rejected=false;
 const api:typeof fetch=async(input,init)=>{if(String(input).endsWith('/results')&&!rejected){rejected=true;await r.db.prepare("UPDATE discovery_reviews SET state='rejected',version=version+1 WHERE candidate_id=?").bind(r.id).run();}return verificationApi(new Request(String(input),init),r.db,{secret:r.secret},at);};
 const source:typeof fetch=async input=>new Response(String(input).endsWith('/robots.txt')?'User-agent: *\nAllow: /':fixtureHtml(String(input).endsWith('/register')?'register':String(input).endsWith('/rules')?'rules':'primary'));
 const report=await runVerification({origin:'https://catalog.example',secret:r.secret,runId:'owner-race',limit:2,candidateIds:[r.id,second],submit:true,checkpoint,sourceFetch:source,apiFetch:api,clock:()=>at,pause:async()=>{}});
 assert.equal(report.completed,2);assert.equal(report.accepted,1);assert.equal(report.results[0]!.response.accepted,false);assert.equal(report.results[1]!.response.accepted,true);assert.equal(await r.db.prepare('SELECT state FROM discovery_reviews WHERE candidate_id=?').bind(r.id).first('state'),'rejected');assert.equal(await r.db.prepare('SELECT count(*) AS n FROM publication_notifications').first('n'),0);
});
