import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import {openLocalD1,migrate} from '../src/local-d1.ts';
import {collectExternal,sendExternal} from '../src/discovery/collector.ts';
import {discoveryIntake,intakeConfig} from '../src/discovery/intake.ts';
import {batchId,signingHeaders,intakePath,digest,type IntakeBatch} from '../src/discovery/intake-contract.ts';
import {publicCatalog} from '../src/catalog-read.ts';
import {catalogHandler} from '../src/web/catalog-handler.ts';

const now=new Date('2026-11-27T12:00:00Z');
async function fixture():Promise<typeof fetch>{const api=await readFile('test/fixtures/hack-club.json','utf8'),rss=await readFile('test/fixtures/uca-rss.xml','utf8'),hcp=await readFile('test/fixtures/discovery21/hcp-tanger.html','utf8');const map:Record<string,string>={'https://hackclub.com/api/v1/events':api,'https://cim.uca.ma/feed/':rss,'https://www.hcp.ma/region-tanger/search/datathon/':hcp};return async(url:RequestInfo|URL)=>new Response(String(url).endsWith('/robots.txt')?'User-agent: *\nAllow: /':map[String(url)]??'Missing',{status:String(url).endsWith('/robots.txt')||map[String(url)]?200:404});}
async function bundle(ids=['uca-rss','hack-club','hcp-tanger']){return collectExternal({ids,runId:randomUUID(),fetcher:await fixture(),mode:'recorded',clock:()=>now,pause:async()=>{}});}
const key=()=>randomBytes(32).toString('hex');
function request(b:IntakeBatch,secret:string,extra:Record<string,string>={},body=JSON.stringify(b)){return new Request('https://test'+intakePath,{method:'POST',headers:{...signingHeaders(secret,batchId(b),body,now),...extra},body});}

test('external collection and atomic intake keep identities, source monitoring, unknown facts and publication boundary',async t=>{
 const r=await openLocalD1(false);t.after(r.close);await migrate(r.db);const secret=key(),config={secret,allowRecorded:true},report=await bundle();const expected=report.results.reduce((n,s)=>n+s.candidates,0);assert.equal(expected,5);assert.equal(report.batches.length,expected);
 const first=report.batches.find(b=>b.source==='hack-club')!;assert.equal((await discoveryIntake(request(first,secret),r.db,config,now)).status,200);assert.equal((await r.db.prepare("SELECT outcome FROM sync_source_runs WHERE source='hack-club'").first())?.outcome,'running');
 for(const b of report.batches){assert.equal((await discoveryIntake(request(b,secret),r.db,config,now)).status,200);assert.equal((await discoveryIntake(request(b,secret),r.db,config,now)).status,200);}
 assert.equal((await r.db.prepare('SELECT count(*) AS n FROM source_evidence').first())?.n,expected);assert.equal((await r.db.prepare('SELECT count(*) AS n FROM discovery_evidence').first())?.n,expected);assert.equal((await r.db.prepare("SELECT count(*) AS n FROM sync_source_runs WHERE outcome='success'").first())?.n,3);
 for(const row of(await r.db.prepare('SELECT observation FROM source_evidence').all<{observation:string}>()).results){const f=JSON.parse(row.observation);assert.equal(f.registrationStatus,'unknown');assert.deepEqual(f.moroccoEligibility,{status:'unknown'});assert.equal(f.registrationDeadline,undefined);assert.equal(f.retrieval.mode,'recorded');}
 assert.equal((await publicCatalog(r.db,'all',{now})).length,0);assert.equal((await r.db.prepare('SELECT count(*) AS n FROM editions').first())?.n,0);assert.equal((await r.db.prepare('PRAGMA foreign_key_check').all()).results.length,0);
 const newer={...first,runId:randomUUID(),part:0,parts:1,checkedAt:'2026-11-27T12:00:01Z',candidate:{...first.candidate!,title:'Updated official source title'}};assert.equal((await discoveryIntake(request(newer,secret),r.db,config,new Date('2026-11-27T12:00:02Z'))).status,200);
 const older={...first,runId:randomUUID(),part:0,parts:1};await discoveryIntake(request(older,secret),r.db,config,now);const payload=await r.db.prepare('SELECT observation FROM source_evidence WHERE source=? AND external_id=?').bind(first.source,first.candidate!.externalId).first<string>('observation');assert.equal(JSON.parse(payload!).title,newer.candidate.title);
});

test('intake is disabled by default; signatures, TTL, safe URLs, publication escalation and size limits fail closed',async t=>{
 const r=await openLocalD1(false);t.after(r.close);await migrate(r.db);const b=(await bundle(['uca-rss'])).batches[0]!,secret=key(),config={secret,allowRecorded:true};
 assert.equal(intakeConfig({}),null);assert.equal((await discoveryIntake(request(b,secret),r.db,null,now)).status,404);
 assert.equal((await discoveryIntake(request(b,key()),r.db,config,now)).status,401);assert.equal((await discoveryIntake(request(b,secret,{'X-Discovery-Timestamp':'1790000000'}),r.db,config,now)).status,401);
 assert.equal((await discoveryIntake(request(b,secret,{},'x'.repeat(16385)),r.db,config,now)).status,413);
 assert.equal((await discoveryIntake(request(b,secret,{},'{broken'),r.db,config,now)).status,400);
 for(const candidate of [{...b.candidate!,eventUrl:'javascript:alert(1)'},{...b.candidate!,eventUrl:'https://127.0.0.1/secret'},{...b.candidate!,moroccoEligibility:{status:'confirmed'}},{...b.candidate!,registrationStatus:'open'},{...b.candidate!,publish:true}]){const bad={...b,candidate} as IntakeBatch;assert.equal((await discoveryIntake(request(bad,secret),r.db,config,now)).status,400);}
 assert.equal((await discoveryIntake(request({...b,retrieval:{...b.retrieval,url:'https://example.com/feed'}},secret),r.db,config,now)).status,400);
 assert.equal((await discoveryIntake(request(b,secret),r.db,{secret,allowRecorded:false},now)).status,400);
 assert.equal((await discoveryIntake(request(b,secret,{Origin:'https://unrelated.example'}),r.db,config,now)).status,200,'authentication is independent of Origin');
 const admin=await catalogHandler(new Request('https://test/admin/discovery',{headers:signingHeaders(secret,batchId(b),JSON.stringify(b),now)}),r.db,{auth:{mode:'disabled'},discovery:{owners:[]},now:()=>now});assert.ok([303,403,404].includes(admin.status));
});

test('durable receipts handle concurrent replay, conflicts, rate limits and transaction failure',async t=>{
 const r=await openLocalD1(false);t.after(r.close);await migrate(r.db);const b={...(await bundle(['uca-rss'])).batches[0]!,part:0,parts:1},secret=key(),config={secret,allowRecorded:true};
 const responses=await Promise.all([1,2].map(()=>discoveryIntake(request(b,secret),r.db,config,now)));assert.deepEqual(responses.map(r=>r.status),[200,200]);assert.equal((await r.db.prepare('SELECT count(*) AS n FROM external_intake_receipts').first())?.n,1);
 const changed={...b,candidate:{...b.candidate!,title:'Conflicting payload'}};assert.equal((await discoveryIntake(request(changed,secret),r.db,config,now)).status,409);
 await r.db.prepare('UPDATE external_intake_limits SET minute_count=60').run();assert.equal((await discoveryIntake(request(b,secret),r.db,config,now)).status,429);const later=new Date(now.getTime()+61000);const body=JSON.stringify(b),retry=new Request('https://test'+intakePath,{method:'POST',headers:signingHeaders(secret,batchId(b),body,later),body});assert.equal((await discoveryIntake(retry,r.db,config,later)).status,200);
 await r.db.prepare('UPDATE external_intake_limits SET day_count=600').run();assert.equal((await discoveryIntake(request(b,secret),r.db,config,now)).status,429);
 await r.db.prepare('UPDATE external_intake_limits SET minute_count=0,day_count=0').run();await r.db.prepare("CREATE TRIGGER fail_intake BEFORE INSERT ON source_evidence BEGIN SELECT RAISE(ABORT,'simulated constraint failure');END").run();const failed={...b,runId:randomUUID()};assert.equal((await discoveryIntake(request(failed,secret),r.db,config,now)).status,409);assert.equal((await r.db.prepare('SELECT count(*) AS n FROM external_intake_receipts').first())?.n,1);await r.db.prepare('DROP TRIGGER fail_intake').run();assert.equal((await discoveryIntake(request(failed,secret),r.db,config,now)).status,200);
});

test('a source failure is independent, preserves existing evidence and is sent as a failed outcome; client retries retain identity',async t=>{
 const sourceFetch=await fixture(),report=await collectExternal({ids:['uca-rss','hack-club'],runId:randomUUID(),mode:'recorded',clock:()=>now,pause:async()=>{},fetcher:async(url,init)=>String(url).includes('cim.uca.ma')?new Response('Unavailable',{status:503}):sourceFetch(url,init)});assert.equal(report.results[0]!.outcome,'failed');assert.equal(report.results[1]!.outcome,'success');
 const r=await openLocalD1(false);t.after(r.close);await migrate(r.db);const good=(await bundle(['uca-rss'])).batches;const secret=key(),config={secret,allowRecorded:true};for(const b of good)await discoveryIntake(request(b,secret),r.db,config,now);for(const b of report.batches)assert.equal((await discoveryIntake(request(b,secret),r.db,config,now)).status,200);assert.equal((await r.db.prepare("SELECT count(*) AS n FROM source_evidence WHERE source='uca-rss'").first())?.n,2);assert.equal((await r.db.prepare("SELECT error FROM source_health WHERE source='uca-rss'").first())?.error,'HTTP_503');
 let n=0;const ids:string[]=[];const live={...good[0]!,retrieval:{...good[0]!.retrieval,mode:'live' as const}};const out=await sendExternal([live],{url:'http://127.0.0.1:1234'+intakePath,secret,clock:()=>now,pause:async()=>{},fetcher:async(_url,init)=>{ids.push(new Headers(init?.headers).get('X-Discovery-Id')!);if(n++===0)throw new Error('Timeout');return Response.json({accepted:true,replay:true});}});assert.equal(out.accepted,1);assert.equal(new Set(ids).size,1);
 await assert.rejects(()=>sendExternal([live],{url:'https://untrusted.example/api/discovery/intake',secret}));assert.ok(digest(JSON.stringify(live)));
 let deliveries=0;const lostAck={...good[0]!,runId:randomUUID(),part:0,parts:1};const resumed=await sendExternal([lostAck],{url:'http://127.0.0.1:1234'+intakePath,secret,clock:()=>now,pause:async()=>{},fetcher:async(url,init)=>{const response=await discoveryIntake(new Request(String(url),init),r.db,config,now);if(deliveries++===0)throw new Error('Acknowledgement lost after commit');return response;}});assert.deepEqual(resumed,{accepted:1,replayed:1});
});

test('a signed collector cannot claim a colliding existing owner job namespace',async t=>{
 const r=await openLocalD1(false);t.after(r.close);await migrate(r.db);const b={...(await bundle(['uca-rss'])).batches[0]!,runId:'existing-owner-job',parts:1,part:0},secret=key(),job=`external:${b.runId}:${b.source}`;
 await r.db.prepare("INSERT INTO sync_runs VALUES(?,'manual',?,'owner-controlled-roster')").bind(job,now.toISOString()).run();
 assert.equal((await discoveryIntake(request(b,secret),r.db,{secret,allowRecorded:true},now)).status,409);assert.equal((await r.db.prepare('SELECT roster_token FROM sync_runs WHERE id=?').bind(job).first())?.roster_token,'owner-controlled-roster');assert.equal((await r.db.prepare('SELECT count(*) AS n FROM sync_source_runs').first())?.n,0);assert.equal((await r.db.prepare('SELECT count(*) AS n FROM external_intake_receipts').first())?.n,0);
});
