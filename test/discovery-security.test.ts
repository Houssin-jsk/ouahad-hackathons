import assert from 'node:assert/strict';
import {test,type TestContext} from 'node:test';
import {createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {openLocalD1,migrate,type Database} from '../src/local-d1.ts';
import {importIntoD1,inspectEdition} from '../src/catalog-write.ts';
import {phase1Sources} from '../src/phase1-seed.ts';
import {deskCandidate,deskInbox,factStates} from '../src/discovery/read.ts';
import {reviewCandidate,DeskError} from '../src/discovery/review.ts';
import {downloadText} from '../src/sources-automatic.ts';
import {authConfig} from '../src/private/auth-config.ts';
import {newSession} from '../src/private/session.ts';
import {catalogHandler} from '../src/web/catalog-handler.ts';
import {addExternal,privateEntries,updateProgress} from '../src/private/entries.ts';
import {getEmailSettings,reconcileUserReminders} from '../src/private/reminders.ts';
import {publicCatalog} from '../src/catalog-read.ts';

const now=new Date('2026-11-21T12:00:00Z'),actor='usr_release_owner';
const facts={title:'Security review — اختبار',eventUrl:'https://official.example/edition',category:'international-online',format:'online'};
async function setup(t:TestContext){const d1=await openLocalD1(false);t.after(d1.close);await migrate(d1.db);await d1.db.prepare("INSERT INTO private_users VALUES (?,'Owner','provider')").bind(actor).run();return d1.db;}
async function observe(db:Database,fields:object=facts,source='uca-rss',externalId='security',at=now){
 const result=await importIntoD1(db,[{name:source,load:async()=>({records:[],observations:[{source,externalId,feedUrl:'https://official.example/feed',checkedAt:at.toISOString(),fields}]})}],{now:at});
 assert.equal(result.sources[0]?.ok,true);return (await deskInbox(db)).rows.find(r=>r.source===source&&r.external_id===externalId)!;
}
async function form(db:Database,id:string,extra:Record<string,string>={}){
 const c=await deskCandidate(db,id);assert.ok(c);const values=new URLSearchParams({version:String(c.version),note:'Checked official evidence',attest:'yes',evidenceUrl:facts.eventUrl,category:'international-online',format:'online',registrationStatus:'unknown',eligibility:'unknown',...extra});
 const tag=(c as typeof c&{reviewTag?:string}).reviewTag;if(tag)values.set('reviewTag',tag);return values;
}

test('a source update between review read and commit cannot approve stale raw evidence',async t=>{
 const db=await setup(t),raw=await observe(db),data=await form(db,raw.candidate_id);let raced=false;
 const racing:Database={prepare:db.prepare.bind(db),batch:async statements=>{if(!raced){raced=true;await observe(db,{...facts,eventStart:'2026-12-20'},'uca-rss','security',new Date(now.getTime()+1000));}return db.batch(statements);}};
 await assert.rejects(()=>reviewCandidate(racing,raw.candidate_id,actor,'approve',data,now),e=>e instanceof DeskError&&e.status===409);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM editions').first())?.n,0);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM discovery_actions').first())?.n,0);
});

test('an owner must reload a revision after source evidence changes, even with a prior conflict acknowledgement',async t=>{
 const db=await setup(t),raw=await observe(db);const revision=await reviewCandidate(db,raw.candidate_id,actor,'approve',await form(db,raw.candidate_id),now);
 const old=await form(db,revision,{acknowledgeConflicts:'yes'});
 await observe(db,{...facts,eventStart:'2026-12-21'},'uca-rss','security',new Date(now.getTime()+1000));
 await assert.rejects(()=>reviewCandidate(db,revision,actor,'approve',old,now),e=>e instanceof DeskError&&e.status===409);
 assert.equal((await publicCatalog(db,'all',{now})).length,0);
});

test('feed redirects cannot make the Worker retrieve a different origin',async()=>{
 const calls:string[]=[];let followed=false;
 const fetcher:typeof fetch=async (url,init)=>{calls.push(String(url));if(init?.redirect!=='manual'){followed=true;return new Response('private network response');}return new Response(null,{status:302,headers:{location:'http://127.0.0.1/private'}});};
 await assert.rejects(()=>downloadText(fetcher,'https://official.example/feed','application/rss+xml'),/redirect/i);
 assert.equal(followed,false);assert.equal(calls.length,1);
});

test('all admin routes and mutations reject non-owners before querying discovery data',async t=>{
 const db=await setup(t),raw=await observe(db);await db.prepare("INSERT INTO private_users VALUES ('usr_visitor','Owner','provider')").run();
 const auth=authConfig({AUTH_MODE:'google',AUTH_ORIGIN:'https://desk.example',GOOGLE_CLIENT_ID:'test',GOOGLE_CLIENT_SECRET:'test'},false);if(auth.mode!=='google')throw new Error();
 const owner=await newSession(db,actor,now,null,auth.policy),other=await newSession(db,'usr_visitor',now,null,auth.policy);
 assert.match(owner.setCookie,/^__Host-ouahad_session=/);for(const flag of ['Secure','HttpOnly','SameSite=Lax'])assert.ok(owner.setCookie.includes(flag));
 let forbiddenQueries=0;const guarded:Database={prepare:query=>{if(!query.startsWith('SELECT s.*, u.name FROM private_sessions'))forbiddenQueries++;return db.prepare(query);},batch:db.batch.bind(db)};
 const paths=['/admin/discovery','/admin/discovery/sources','/admin/discovery/inbox','/admin/discovery/candidates/'+raw.candidate_id,'/admin/discovery/runs/private-history','/admin/discovery/run'];
 for(const path of paths)for(const method of ['GET','HEAD','POST','PUT','DELETE']){
  const response=await catalogHandler(new Request('https://desk.example'+path+'?user_id='+actor,{method,headers:{cookie:other.setCookie.split(';')[0]!,origin:'https://desk.example','content-type':'application/x-www-form-urlencoded'},...(method==='POST'?{body:new URLSearchParams({csrf:other.session.csrf,action:'approve',version:'0',note:'Forgery'})}:{})}),guarded,{auth,discovery:{owners:[actor],manualRuns:true},now:()=>now});
  assert.equal(response.status,403);const body=await response.text();assert.ok(!body.includes(facts.title));assert.equal(response.headers.get('cache-control'),'private, no-store');
 }
 assert.equal(forbiddenQueries,0,'non-owners cannot query candidates, evidence or audits through any method');
 const post=await form(db,raw.candidate_id);post.set('csrf',owner.session.csrf);post.set('action','approve');
 const send=(cookie:string,body:URLSearchParams,origin='https://desk.example',clock=now)=>catalogHandler(new Request('https://desk.example/admin/discovery/candidates/'+raw.candidate_id,{method:'POST',headers:{cookie,origin,'content-type':'application/x-www-form-urlencoded'},body}),db,{auth,discovery:{owners:[actor]},now:()=>clock});
 for(const cookie of ['', '__Host-ouahad_session='+ '0'.repeat(64),owner.setCookie.split(';')[0]+'; '+owner.setCookie.split(';')[0]])assert.equal((await send(cookie,post)).status,401);
 assert.equal((await send(owner.setCookie.split(';')[0]!,post,undefined,new Date(now.getTime()+9*3600_000))).status,401);
 const otherRealm=await newSession(db,actor,now,null,{...auth.policy,realm:'other-provider-client'});assert.equal((await send(otherRealm.setCookie.split(';')[0]!,post)).status,401);
 assert.equal((await send(owner.setCookie.split(';')[0]!,post,'https://attacker.example')).status,403);
 const forged=new URLSearchParams(post);forged.set('csrf',other.session.csrf);assert.equal((await send(owner.setCookie.split(';')[0]!,forged)).status,403);
 const missing=new URLSearchParams(post);missing.delete('reviewTag');assert.equal((await send(owner.setCookie.split(';')[0]!,missing)).status,409);
 const polluted=new URLSearchParams(post);polluted.append('action','reject');assert.equal((await send(owner.setCookie.split(';')[0]!,polluted)).status,400);
 const bypass=new URLSearchParams(post);bypass.set('action','publish');assert.equal((await send(owner.setCookie.split(';')[0]!,bypass)).status,400,'raw intake cannot skip to publication');
 assert.equal((await db.prepare('SELECT count(*) AS n FROM editions').first())?.n,0);
});

test('failed review batches roll back drafts, source links, dispositions, identity claims and audit together',async t=>{
 const db=await setup(t),raw=await observe(db),data=await form(db,raw.candidate_id);
 const failing:Database={prepare:db.prepare.bind(db),batch:statements=>db.batch([...statements,db.prepare("INSERT INTO discovery_guards VALUES ('forced-failure',0)")])};
 await assert.rejects(()=>reviewCandidate(failing,raw.candidate_id,actor,'approve',data,now));
 for(const table of ['editions','edition_revisions','discovery_reviews','discovery_claims','discovery_actions','discovery_guards'])assert.equal((await db.prepare('SELECT count(*) AS n FROM '+table).first())?.n,0,table);
 assert.equal((await db.prepare('SELECT edition_id FROM source_evidence').first())?.edition_id,null);
 const revision=await reviewCandidate(db,raw.candidate_id,actor,'approve',await form(db,raw.candidate_id),now);
 assert.match(revision,/^r-/);const audit=await db.prepare("SELECT actor_user_id,occurred_at FROM discovery_actions WHERE action='draft'").first();assert.equal(audit?.actor_user_id,actor);assert.equal(audit?.occurred_at,now.toISOString());
 assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
});

async function legacy(db:Database){
 await db.prepare('CREATE TABLE catalog_migrations(name TEXT PRIMARY KEY NOT NULL,checksum TEXT NOT NULL)').run();
 for(const name of (await readdir('migrations')).filter(n=>/^000[1-7]_/.test(n)).sort()){
  const sql=await readFile('migrations/'+name,'utf8');await db.batch([...sql.split(/^-- statement-break\s*$/m).map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)),db.prepare('INSERT INTO catalog_migrations VALUES (?,?)').bind(name,createHash('sha256').update(sql.replace(/\r\n/g,'\n')).digest('hex'))]);
 }
}
test('0008 upgrades a populated legacy database atomically, preserves every legacy row, and is safe through the migration runner twice',async t=>{
 const runtime=await openLocalD1(false);t.after(runtime.close);const db=runtime.db;await legacy(db);
 const result=await importIntoD1(db,await phase1Sources(),{now});assert.equal(result.totals?.editions,10);
 const entries=(await db.prepare('SELECT id,pending_revision_id FROM editions ORDER BY id LIMIT 2').all<{id:string;pending_revision_id:string}>()).results;
 // Faithful pre-0008 publication: the new writer correctly requires the new actor column.
 for(const entry of entries)await db.batch([
  db.prepare("UPDATE edition_revisions SET review_state='approved',decided_at=? WHERE id=?").bind(now.toISOString(),entry.pending_revision_id),
  db.prepare("INSERT INTO owner_actions(edition_id,revision_id,action,occurred_at,note) VALUES (?,?,'publish',?,'Legacy approval')").bind(entry.id,entry.pending_revision_id,now.toISOString()),
  db.prepare("UPDATE editions SET publication_state='published',approved_revision_id=pending_revision_id,pending_revision_id=NULL WHERE id=?").bind(entry.id),
 ]);
 await db.prepare("INSERT INTO private_users VALUES (?,'Owner','provider')").bind(actor).run();await db.prepare("INSERT INTO private_users VALUES ('usr_second','Second','provider')").run();
 await db.prepare('INSERT INTO provider_identities VALUES (?,?,?,?)').bind('https://accounts.google.com','synthetic-upgrade-subject',actor,now.toISOString()).run();
 await db.prepare(`INSERT INTO email_deliveries(id,kind,user_id,encrypted_payload,state,next_attempt_at,expires_at,created_at,updated_at)
  VALUES ('upgrade-queued-mail','reminder',?,'synthetic-encrypted-payload','queued',?,?,?,?)`).bind(actor,now.toISOString(),'2026-12-20T00:00:00Z',now.toISOString(),now.toISOString()).run();
 await db.prepare("INSERT INTO email_budget_reservations VALUES ('upgrade-queued-mail','synthetic-budget','reminders')").run();
 const auth=authConfig({AUTH_MODE:'google',AUTH_ORIGIN:'https://desk.example',GOOGLE_CLIENT_ID:'test',GOOGLE_CLIENT_SECRET:'test'},false);if(auth.mode!=='google')throw new Error();await newSession(db,actor,now,null,auth.policy);
 for(const user of [actor,'usr_second']){
  const id=await addExternal(db,user,{title:'Private upgrade fixture',domain:'Data',eventUrl:null,stage:{name:'Final',eventStart:'2026-12-20',eventEnd:null,timeZone:'Africa/Casablanca',format:'online',entry:'direct',requiresStage:null,fixedAttendance:true}},now);
  const stage=(await privateEntries(db,user,now,id))[0]!.stages[0]!.key;await updateProgress(db,user,id,stage,'decision','accepted',now);await getEmailSettings(db,user,now);await reconcileUserReminders(db,user,now,false);
 }
 // The schema already has account, session, progress and waiting-reminder records before 0008.
 const tables=(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT GLOB '_cf_*' ORDER BY name").all<{name:string}>()).results;
 const snapshots:Record<string,{columns:string;rows:unknown[]}>={};
 for(const {name}of tables){const columns=(await db.prepare('PRAGMA table_info('+name+')').all<{name:string}>()).results.map(c=>'"'+c.name+'"').join(',');snapshots[name]={columns,rows:(await db.prepare('SELECT '+columns+' FROM '+name+' ORDER BY rowid').all()).results};}
 const failure:Database={prepare:db.prepare.bind(db),batch:statements=>db.batch([...statements,db.prepare("INSERT INTO discovery_guards VALUES ('migration-failure',0)")])};
 await assert.rejects(()=>migrate(failure));assert.equal((await db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name='discovery_evidence'").first())?.n,0,'failed DDL batch rolls back its schema and checksum');
 assert.deepEqual(await migrate(db),['0008_discovery_desk.sql','0009_external_discovery.sql','0010_publication_automation.sql','0011_verification_runner.sql']);assert.deepEqual(await migrate(db),[]);
 for(const [table,{columns,rows}]of Object.entries(snapshots)){if(table==='catalog_migrations')continue;assert.deepEqual((await db.prepare('SELECT '+columns+' FROM '+table+' ORDER BY rowid').all()).results,rows,table+' rows preserved');}
 assert.equal((await db.prepare('SELECT count(*) AS n FROM discovery_evidence').first())?.n,(await db.prepare('SELECT count(*) AS n FROM source_evidence').first())?.n);
 assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM owner_actions WHERE actor_user_id IS NULL').first())?.n,2);
 const indexes=(await db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name IN ('discovery_evidence','discovery_actions')").all<{name:string}>()).results.map(i=>i.name);assert.ok(indexes.includes('discovery_evidence_identity'));assert.ok(indexes.includes('discovery_action_candidate'));
 const detail=await inspectEdition(db,entries[0]!.id);assert.equal(detail.publicationState,'published');assert.equal((await publicCatalog(db,'all',{now})).length,2);
});

test('closed applications stay archived while the event is upcoming; unknown dates and online eligibility remain unknown',async t=>{
 const db=await setup(t);
 for(const [n,extra]of [{registrationStatus:'closed',registrationNote:'Official registrations closed',eventStartDate:'2026-12-20',eventStartState:'confirmed',registrationDeadlineDate:'2026-11-20',registrationDeadlineState:'confirmed'},{}].entries()){
  const raw=await observe(db,{...facts,title:facts.title+' '+n,eventUrl:facts.eventUrl+'/'+n},'uca-rss','case-'+n);
  const revision=await reviewCandidate(db,raw.candidate_id,actor,'approve',await form(db,raw.candidate_id,extra as Record<string,string>),now);
  assert.equal((await publicCatalog(db,'all',{now})).length,n,'approval never publishes');await reviewCandidate(db,revision,actor,'approve',await form(db,revision),now);
 }
 const all=await publicCatalog(db,'all',{now});assert.equal(all.length,2);assert.equal((await publicCatalog(db,'open',{now})).length,0);
 const archive=await publicCatalog(db,'archive',{now});assert.equal(archive.length,1);assert.equal(archive[0]!.stages[0]!.registrationDeadline,'2026-11-20');
 const unknown=all.find(e=>e.title.endsWith(' 1'))!;assert.equal(unknown.stages[0]!.registrationDeadline,null);assert.equal(unknown.stages[0]!.status,'unknown');assert.equal(unknown.stages[0]!.moroccoEligibility.status,'unknown');
});

test('same-origin feed redirects and retries have strict bounds and actionable errors',async()=>{
 let calls=0;const moved:typeof fetch=async(url,init)=>{calls++;assert.equal(init?.redirect,'manual');return String(url).endsWith('/feed')?new Response(null,{status:301,headers:{location:'/rss'}}):new Response('official feed');};
 assert.equal(await downloadText(moved,'https://official.example/feed','application/rss+xml'),'official feed');assert.equal(calls,2);
 calls=0;await assert.rejects(()=>downloadText(async()=>{calls++;return new Response(null,{status:302,headers:{location:'/loop'}});},'https://official.example/feed','application/rss+xml'),/redirect refused/i);assert.equal(calls,4);
 calls=0;await assert.rejects(()=>downloadText(async()=>{calls++;return new Response(null,{status:503});},'https://official.example/feed','application/rss+xml'),/HTTP 503 from https:\/\/official.example\/feed/);assert.equal(calls,3);
});

test('malformed raw URLs and dates cannot break the inbox or render executable source markup',async t=>{
 const db=await setup(t),payload='<svg onload="document.documentElement.dataset.sourceExecuted=1">';
 const result=await importIntoD1(db,[{name:'raw-untrusted',load:async()=>({records:[],observations:[{source:'raw-untrusted',externalId:'malformed',feedUrl:'javascript:alert(1)',checkedAt:now.toISOString(),fields:{...facts,title:payload,eventUrl:'not a URL',registrationDeadline:'2026-99-99',eventStart:'INVALIDTdate',timeZone:'Invalid/Zone',sourceText:payload}}]})}],{now});assert.equal(result.sources[0]?.ok,true);
 const inbox=await deskInbox(db);assert.equal(inbox.rows.length,1);const id=inbox.rows[0]!.candidate_id;
 const auth=authConfig({AUTH_MODE:'google',AUTH_ORIGIN:'https://desk.example',GOOGLE_CLIENT_ID:'test',GOOGLE_CLIENT_SECRET:'test'},false);if(auth.mode!=='google')throw new Error();const session=await newSession(db,actor,now,null,auth.policy);
 for(const path of ['/admin/discovery/inbox','/admin/discovery/candidates/'+id]){const response=await catalogHandler(new Request('https://desk.example'+path,{headers:{cookie:session.setCookie.split(';')[0]!}}),db,{auth,discovery:{owners:[actor]},now:()=>now});assert.equal(response.status,200);const body=await response.text();assert.ok(!body.includes('<svg onload='));assert.ok(!/href=["']javascript:/i.test(body));assert.ok(body.includes('&lt;svg'));}
 await assert.rejects(async()=>reviewCandidate(db,id,actor,'approve',await form(db,id),now));assert.equal((await publicCatalog(db,'all',{now})).length,0);
});

test('current evidence takes priority over long historical tails when checking conflicting facts',async t=>{
 const db=await setup(t),raw=await observe(db,{...facts,eventStart:'2026-12-21'});
 const revision=await reviewCandidate(db,raw.candidate_id,actor,'approve',await form(db,raw.candidate_id,{eventStartDate:'2026-12-20',eventStartState:'confirmed'}),now);
 const editionId=(await deskCandidate(db,revision))!.edition_id!;await observe(db,{...facts,eventStart:'2026-12-20'},'hack-club','second-source');
 await db.prepare("UPDATE source_evidence SET edition_id=? WHERE source='hack-club'").bind(editionId).run();
 await db.batch(Array.from({length:44},(_,n)=>db.prepare("UPDATE source_evidence SET observation=? WHERE source='hack-club'").bind(JSON.stringify({...facts,eventStart:n===43?'2026-12-20':new Date(Date.UTC(2027,0,1+n)).toISOString().slice(0,10)}))));
 const candidate=(await deskCandidate(db,revision))!;assert.ok(candidate.evidence.some(e=>e.source==='uca-rss'&&e.current));assert.equal(factStates(candidate).find(f=>f.key==='eventStart')?.state,'conflicting');
});

test('an assessed correction cannot label a different original source value as confirmed',async t=>{
 const db=await setup(t),raw=await observe(db,{...facts,registrationDeadline:'2026-12-03',review:{url:facts.eventUrl,checkedAt:now.toISOString()}});
 assert.equal(factStates((await deskCandidate(db,raw.candidate_id))!).find(f=>f.key==='registrationDeadline')?.state,'unconfirmed','raw source metadata cannot attest to itself');
 const revision=await reviewCandidate(db,raw.candidate_id,actor,'approve',await form(db,raw.candidate_id,{registrationDeadlineDate:'2026-12-04',registrationDeadlineState:'confirmed'}),now);
 const source=await deskCandidate(db,raw.candidate_id);assert.notEqual(factStates(source!).find(f=>f.key==='registrationDeadline')?.state,'confirmed');
 assert.equal((await deskCandidate(db,revision))?.facts.registrationDeadline,'2026-12-04');
 await reviewCandidate(db,revision,actor,'approve',await form(db,revision,{acknowledgeConflicts:'yes'}),now);
 assert.equal(factStates((await deskCandidate(db,raw.candidate_id))!).find(f=>f.key==='registrationDeadline')?.state,'conflicting');
});
