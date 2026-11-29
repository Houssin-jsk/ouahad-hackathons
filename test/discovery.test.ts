import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID,createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {openLocalD1,migrate,type Database} from '../src/local-d1.ts';
import {importIntoD1,inspectEdition} from '../src/catalog-write.ts';
import {publicCatalog} from '../src/catalog-read.ts';
import type {Source} from '../src/importer.ts';
import {deskCandidate,deskInbox,deskOverview,factStates} from '../src/discovery/read.ts';
import {reviewCandidate as decideCandidate,DeskError} from '../src/discovery/review.ts';
import {runFromDesk,manualCooldownMs} from '../src/discovery/run.ts';
import {discoveryDeskConfig} from '../src/discovery/config.ts';
import {authConfig} from '../src/private/auth-config.ts';
import {newSession} from '../src/private/session.ts';
import {catalogHandler} from '../src/web/catalog-handler.ts';
import {safeReturn} from '../src/private/oidc.ts';

const now=new Date('2026-11-21T12:00:00Z'),actor='usr_owner';
// Model a freshly opened review form; stale-browser tests exercise the real function directly.
async function reviewCandidate(...args:Parameters<typeof decideCandidate>){const c=await deskCandidate(args[0],args[1]);if(c&&!args[4].has('reviewTag'))args[4].set('reviewTag',c.reviewTag);return decideCandidate(...args);}
export const rawFacts={title:'Discovery integration — اختبار',eventUrl:'https://organizer.example/hackathon',category:'international-online',format:'online',registrationDeadline:'2026-12-03'};
async function setup(t:{after:(fn:()=>Promise<void>)=>void}){const d1=await openLocalD1(false);t.after(d1.close);await migrate(d1.db);for(const id of [actor,'usr_other'])await d1.db.prepare("INSERT INTO private_users(id,name,kind) VALUES(?,?,'provider')").bind(id,'same@example.test').run();return d1.db;}
export async function observe(db:Database,fields:object=rawFacts,source='uca-rss',externalId='discovered',at=now){
 const adapter:Source={name:source,load:async()=>({records:[],observations:[{source,externalId,feedUrl:'https://official.example/feed',checkedAt:at.toISOString(),fields}]})};
 const report=await importIntoD1(db,[adapter],{now:at});assert.equal(report.sources[0]?.ok,true,JSON.stringify(report.sources));
 return (await deskInbox(db)).rows.find(row=>row.kind==='evidence'&&row.source===source&&row.external_id===externalId)!;
}
export function approval(version=0){return new URLSearchParams({version:String(version),note:'Checked the official announcement',attest:'yes',evidenceUrl:rawFacts.eventUrl,category:'international-online',format:'online',registrationStatus:'unknown',eligibility:'unknown',registrationDeadlineDate:'2026-12-03',registrationDeadlineState:'unconfirmed'});}

test('desk retains source evidence versions, unknown dates and draft/public review boundaries in real D1',async t=>{
 const db=await setup(t);const raw=await observe(db);await observe(db,rawFacts,'uca-rss','discovered',new Date(now.getTime()+1000));
 assert.equal((await db.prepare('SELECT count(*) AS n FROM discovery_evidence').first())?.n,1,'unchanged observations do not create candidates');
 const pendingId=await reviewCandidate(db,raw.candidate_id,actor,'approve',approval(),now);assert.match(pendingId,/^r-/);
 const pending=await deskCandidate(db,pendingId);assert.equal(pending?.facts.registrationDeadline,null,'unconfirmed extracted deadline does not become verified');
 assert.equal((await publicCatalog(db,'all',{now})).length,0,'intake approval only creates a draft');
 assert.equal((await db.prepare('SELECT observation FROM source_evidence').first())?.observation,JSON.stringify(rawFacts),'manual review never overwrites raw observation');
 await assert.rejects(()=>reviewCandidate(db,raw.candidate_id,actor,'approve',approval(),now),DeskError);
 await reviewCandidate(db,pendingId,actor,'approve',new URLSearchParams({version:'0',note:'Explicit owner publication'}),now);
 assert.equal((await publicCatalog(db,'all',{now})).length,1);assert.equal((await publicCatalog(db,'open',{now})).length,0);
 assert.equal((await db.prepare('SELECT actor_user_id FROM owner_actions').first())?.actor_user_id,actor);
 const changed=await observe(db,{...rawFacts,registrationDeadline:'2026-12-04'},'uca-rss','discovered',new Date(now.getTime()+2000));
 assert.notEqual(changed.candidate_id,raw.candidate_id);assert.equal((await db.prepare('SELECT count(*) AS n FROM discovery_evidence').first())?.n,2);
 const data=approval();data.set('registrationDeadlineDate','2026-12-04');data.set('registrationDeadlineState','confirmed');
 const proposed=await reviewCandidate(db,changed.candidate_id,actor,'approve',data,new Date(now.getTime()+3000));
 const edition=await inspectEdition(db,pending!.edition_id!);assert.equal(edition.approved?.facts.registrationDeadline,null);assert.equal(edition.pending?.facts.registrationDeadline,'2026-12-04');
 await assert.rejects(()=>reviewCandidate(db,proposed,actor,'approve',new URLSearchParams({version:'0',note:'Changed verified date'}),now),DeskError);
 await reviewCandidate(db,proposed,actor,'reject',new URLSearchParams({version:'0',note:'Keep the current approved facts'}),now);
 assert.equal((await inspectEdition(db,pending!.edition_id!)).publicationState,'published');assert.equal((await publicCatalog(db,'all',{now}))[0]?.stages[0]?.registrationDeadline,null);
});

test('candidate defer/reject and stale decisions are audited; definite duplicates cannot create another edition',async t=>{
 const db=await setup(t),raw=await observe(db);
 await reviewCandidate(db,raw.candidate_id,actor,'defer',new URLSearchParams({version:'0',note:'Awaiting organizer rules'}),now);
 assert.equal((await deskCandidate(db,raw.candidate_id))?.state,'deferred');
 await assert.rejects(()=>reviewCandidate(db,raw.candidate_id,actor,'reject',new URLSearchParams({version:'0',note:'Stale browser'}),now),DeskError);
 const draft=await reviewCandidate(db,raw.candidate_id,actor,'approve',approval(1),now),target=(await deskCandidate(db,draft))!.edition_id!;
 const duplicate=await observe(db,rawFacts,'hack-club','second');assert.ok(duplicate.matches.some(m=>m.id===target&&m.reason==='same-official-url'));
 await assert.rejects(()=>reviewCandidate(db,duplicate.candidate_id,actor,'approve',approval(),now),DeskError);
 await reviewCandidate(db,duplicate.candidate_id,actor,'duplicate',new URLSearchParams({version:'0',note:'Same official announcement',duplicateOf:target}),now);
 assert.equal((await deskOverview(db,now)).summary.duplicate,1);assert.equal((await db.prepare('SELECT count(*) AS n FROM editions').first())?.n,1);
 assert.equal((await db.prepare("SELECT edition_id FROM source_evidence WHERE source='hack-club'").first())?.edition_id,null,'duplicate marking does not invent an edition link');
 const rejected=await observe(db,{...rawFacts,title:'Another announcement',eventUrl:'https://organizer.example/other'},'uca-rss','other');
 await reviewCandidate(db,rejected.candidate_id,actor,'reject',new URLSearchParams({version:'0',note:'Not a hackathon'}),now);assert.equal((await deskCandidate(db,rejected.candidate_id))?.state,'rejected');
 assert.equal((await db.prepare('SELECT count(*) AS n FROM discovery_actions').first())?.n,4);
});

test('conflicting current source evidence stays visible and cannot silently replace approved facts',async t=>{
 const db=await setup(t),raw=await observe(db),data=approval();data.set('registrationDeadlineState','confirmed');
 const draft=await reviewCandidate(db,raw.candidate_id,actor,'approve',data,now);await reviewCandidate(db,draft,actor,'approve',new URLSearchParams({version:'0',note:'Publish checked draft'}),now);
 const changed=await observe(db,{...rawFacts,registrationDeadline:'2026-12-05'},'uca-rss','discovered',new Date(now.getTime()+1000));
 const detail=await deskCandidate(db,changed.candidate_id);assert.equal(factStates(detail!).find(f=>f.key==='registrationDeadline')?.state,'conflicting');
 assert.equal((await publicCatalog(db,'all',{now}))[0]?.stages[0]?.registrationDeadline,'2026-12-03');assert.equal(detail?.evidence.length,2);
 const disagreement=approval();disagreement.set('registrationDeadlineState','conflicting');await assert.rejects(()=>reviewCandidate(db,changed.candidate_id,actor,'approve',disagreement,now),DeskError);
});

test('manual discovery reuses leases, independently records source failures, deduplicates retries and enforces a shared allowance',async t=>{
 const db=await setup(t);let calls=0,release!:()=>void;const held=new Promise<void>(resolve=>release=resolve);
 const config={owners:[actor],manualRuns:true,sources:async()=>[{name:'uca-rss',load:async()=>{calls++;await held;return {records:[],observations:[{source:'uca-rss',externalId:'recorded',feedUrl:'https://official.example/feed',checkedAt:now.toISOString(),fields:rawFacts}]};}},{name:'hack-club',load:async()=>{throw new Error('Simulated source failure');}}]};
 const id=randomUUID();const first=runFromDesk(db,config,actor,id,()=>now);
 while(!calls)await new Promise(r=>setTimeout(r,5));
 const replay=await runFromDesk(db,config,actor,id,()=>now);assert.equal(replay.state,'running');
 await assert.rejects(()=>runFromDesk(db,config,actor,randomUUID(),()=>now),e=>e instanceof DeskError&&e.status===429);
 release();const completed=await first;assert.equal(completed.state,'completed');assert.equal(calls,1);
 const status=await deskOverview(db,now);assert.equal(status.failed,1);assert.equal(status.latest,1);assert.equal(status.status.sources.find(s=>s.source==='uca-rss')?.latest?.outcome,'success');
 await runFromDesk(db,config,actor,id,()=>now);assert.equal(calls,1);
 const later=new Date(now.getTime()+manualCooldownMs+1);await runFromDesk(db,config,actor,randomUUID(),()=>later);assert.equal(calls,2);assert.equal((await db.prepare('SELECT count(*) AS n FROM discovery_evidence').first())?.n,1);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM sync_runs').first())?.n,2);
});

test('every admin read/write requires a server-validated owner session and CSRF; demo never enables production admin',async t=>{
 const db=await setup(t),raw=await observe(db);const auth=authConfig({AUTH_MODE:'google',AUTH_ORIGIN:'https://local.example',GOOGLE_CLIENT_ID:'test-client',GOOGLE_CLIENT_SECRET:'test-secret'},false);if(auth.mode!=='google')throw new Error();
 const owner=await newSession(db,actor,now,null,auth.policy),other=await newSession(db,'usr_other',now,null,auth.policy);
 const send=(path:string,cookie?:string,data?:URLSearchParams,origin='https://local.example',enabled=true)=>catalogHandler(new Request('https://local.example'+path,{method:data?'POST':'GET',headers:{...(cookie?{cookie:cookie.split(';')[0]!}:{}),...(data?{'content-type':'application/x-www-form-urlencoded',origin}:{})},body:data}),db,{auth,now:()=>now,...(enabled?{discovery:{owners:[actor]}}:{})});
 assert.equal((await send('/admin/discovery')).status,303);
 for(const path of ['/admin/discovery','/admin/discovery/sources','/admin/discovery/inbox','/admin/discovery/candidates/'+raw.candidate_id,'/admin/discovery/runs/nope'])assert.equal((await send(path,other.setCookie)).status,403);
 assert.equal((await send('/admin/discovery',owner.setCookie)).status,200);assert.equal((await send('/admin/discovery',owner.setCookie,undefined,undefined,false)).status,404);
 assert.equal((await send('/admin/discovery/run',undefined,new URLSearchParams({command:randomUUID()}))).status,401);
 assert.equal((await send('/admin/discovery/run',owner.setCookie,new URLSearchParams({command:randomUUID()}))).status,403);
 assert.equal((await send('/admin/discovery/run',owner.setCookie,new URLSearchParams({csrf:owner.session.csrf,command:randomUUID()}))).status,409,'Worker/default configuration cannot run discovery through HTTP');
 const post=new URLSearchParams({csrf:owner.session.csrf,version:'0',note:'Needs review',action:'defer',reviewTag:(await deskCandidate(db,raw.candidate_id))!.reviewTag});
 assert.equal((await send('/admin/discovery/candidates/'+raw.candidate_id,owner.setCookie,post,'https://attacker.example')).status,403);
 assert.equal((await send('/admin/discovery/candidates/'+raw.candidate_id,other.setCookie,post)).status,403);
 assert.equal((await send('/admin/discovery/candidates/'+raw.candidate_id,owner.setCookie,post)).status,303);
 assert.equal((await deskCandidate(db,raw.candidate_id))?.state,'deferred');
 assert.equal(discoveryDeskConfig({AUTH_MODE:'demo',DISCOVERY_DESK_ENABLED:'true',DISCOVERY_OWNER_USER_IDS:'dev-aya'},false),undefined);
 assert.equal(discoveryDeskConfig({AUTH_MODE:'google',DISCOVERY_DESK_ENABLED:'true'}),undefined);
 assert.equal(safeReturn('/admin/discovery/inbox?state=deferred','ar'),'/admin/discovery/inbox?state=deferred&lang=ar');assert.equal(safeReturn('//attacker.example/admin/discovery'),'/my');assert.equal(safeReturn('/admin/anything'),'/my');
});

test('migration upgrades existing D1 data without resetting catalog, private history or old migration checksums',async t=>{
 const d1=await openLocalD1(false);t.after(d1.close);const db=d1.db;
 await db.prepare('CREATE TABLE catalog_migrations(name TEXT PRIMARY KEY NOT NULL,checksum TEXT NOT NULL)').run();
 for(const name of (await readdir('migrations')).filter(name=>/^000[1-7]_/.test(name)).sort()){
  const text=await readFile('migrations/'+name,'utf8');await db.batch([...text.split(/^-- statement-break\s*$/m).map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)),db.prepare('INSERT INTO catalog_migrations VALUES(?,?)').bind(name,createHash('sha256').update(text.replace(/\r\n/g,'\n')).digest('hex'))]);
 }
 await db.prepare("INSERT INTO private_users VALUES('dev-aya','Aya','demo')").run();
 await importIntoD1(db,[{name:'legacy',load:async()=>({records:[],observations:[{source:'legacy',externalId:'old',feedUrl:'https://official.example/feed',checkedAt:now.toISOString(),fields:rawFacts}]})}],{now});
 assert.deepEqual(await migrate(db),['0008_discovery_desk.sql','0009_external_discovery.sql','0010_publication_automation.sql','0011_verification_runner.sql']);assert.deepEqual(await migrate(db),[]);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM source_evidence').first())?.n,1);assert.equal((await db.prepare('SELECT count(*) AS n FROM discovery_evidence').first())?.n,1);assert.equal((await db.prepare("SELECT name FROM private_users WHERE id='dev-aya'").first())?.name,'Aya');
});


test('concurrent owner approvals cannot create two editions for the same deterministic identity',async t=>{
 const db=await setup(t),one=await observe(db),two=await observe(db,rawFacts,'hack-club','other');
 assert.ok(two.matches.some(m=>m.candidate&&m.id===one.candidate_id),'unreviewed inbox matches are warned about too');
 const results=await Promise.allSettled([reviewCandidate(db,one.candidate_id,actor,'approve',approval(),now),reviewCandidate(db,two.candidate_id,actor,'approve',approval(),now)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal((await db.prepare('SELECT count(*) AS n FROM editions').first())?.n,1);assert.equal((await db.prepare('SELECT count(*) AS n FROM discovery_actions').first())?.n,1);assert.equal((await publicCatalog(db,'all',{now})).length,0);
});

test('same-title different-link matches require an explicit distinct-edition decision; matching never merges evidence',async t=>{
 const db=await setup(t),one=await observe(db);await reviewCandidate(db,one.candidate_id,actor,'approve',approval(),now);
 const two=await observe(db,{...rawFacts,eventUrl:'https://another-official.example/edition'},'hack-club','distinct');
 assert.ok(two.matches.some(m=>m.reason==='same-title-needs-evidence'));
 await assert.rejects(()=>reviewCandidate(db,two.candidate_id,actor,'approve',approval(),now),DeskError);
 const verified=approval();verified.set('distinct','yes');const revision=await reviewCandidate(db,two.candidate_id,actor,'approve',verified,now);assert.match(revision,/^r-/);assert.equal((await db.prepare('SELECT count(*) AS n FROM editions').first())?.n,2);
});

test('a full inbox page uses a constant number of D1 queries rather than one catalog scan per row',async t=>{
 const db=await setup(t);await importIntoD1(db,[{name:'uca-rss',load:async()=>({records:[],observations:Array.from({length:30},(_,n)=>({source:'uca-rss',externalId:'budget-'+n,feedUrl:'https://official.example/feed',checkedAt:now.toISOString(),fields:{...rawFacts,title:'Recorded announcement '+n,eventUrl:'https://official.example/events/'+n}}))})}],{now});
 let queries=0;const counted:Database={prepare:query=>{queries++;return db.prepare(query);},batch:db.batch.bind(db)};
 const inbox=await deskInbox(counted);assert.equal(inbox.rows.length,25);assert.equal(inbox.total,30);assert.ok(queries<=6,'D1 queries per page: '+queries);
});

test('concurrent publication approves the exact revision once and records one owner action',async t=>{
 const db=await setup(t),raw=await observe(db);
 const revision=await reviewCandidate(db,raw.candidate_id,actor,'approve',approval(),now);
 const decision=()=>new URLSearchParams({version:'0',note:'Publish the exact reviewed revision'});
 const results=await Promise.allSettled([reviewCandidate(db,revision,actor,'approve',decision(),now),reviewCandidate(db,revision,actor,'approve',decision(),now)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal((await publicCatalog(db,'all',{now})).length,1);
 assert.equal((await db.prepare("SELECT count(*) AS n FROM owner_actions WHERE action='publish'").first())?.n,1);
 assert.equal((await db.prepare("SELECT count(*) AS n FROM discovery_actions WHERE action='publish'").first())?.n,1);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM discovery_guards').first())?.n,0,'transaction fences never leave partial decisions behind');
});
