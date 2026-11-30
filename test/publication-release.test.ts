import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import {openLocalD1,migrate} from '../src/local-d1.ts';
import {publicationReleaseFiles,inspectPublicationRelease,publicationJournalSql,publicationMirrorSql} from '../src/migrations/publication-release.ts';
import {journalSql,mirrorSql} from '../src/migrations/wrangler-release.ts';
import {externalJournalSql,externalMirrorSql} from '../src/migrations/external-release.ts';
import {fixtureDatabase,applicationSnapshot} from '../scripts/migration-fixture.ts';
import {sendPublicationTest} from '../src/automation/email-test.ts';
import {publicationEmailConfig,type ResendConfig} from '../src/email/config.ts';
import {authConfig} from '../src/private/auth-config.ts';
import {newSession} from '../src/private/session.ts';
import {discoveryRoutes} from '../src/web/discovery-routes.ts';

test('0010 validated mirror transaction preserves all prior rows, rolls back failure and refuses repeat/partial states',async t=>{
 const r=await fixtureDatabase();t.after(r.close);const db=r.db,files=await publicationReleaseFiles({historicalPack:true});
 const sqls=async(i:number)=>(await readFile(files[i]!.path,'utf8')).split(/^-- statement-break\s*$/m).filter(s=>s.trim()).map(s=>db.prepare(s));
 await db.prepare(journalSql).run();await db.prepare(mirrorSql(files[7]!.checksum)).run();await db.batch([...await sqls(7),db.prepare('INSERT INTO discovery_wrangler_migrations(name) VALUES(?)').bind(files[7]!.name)]);
 await db.prepare(externalJournalSql).run();await db.prepare(externalMirrorSql(files[8]!.checksum)).run();await db.batch([...await sqls(8),db.prepare('INSERT INTO external_wrangler_migrations(name) VALUES(?)').bind(files[8]!.name)]);
 assert.deepEqual((await inspectPublicationRelease(db,files)).pending,[files[9]!.name]);
 await db.prepare(publicationJournalSql).run();await db.prepare(publicationMirrorSql(files[9]!.checksum)).run();
 const before=await applicationSnapshot(db);
 await db.prepare("CREATE TRIGGER publication_fixture_fail AFTER INSERT ON publication_wrangler_migrations BEGIN SELECT RAISE(ABORT,'isolated rollback'); END").run();
 const apply=async()=>db.batch([...await sqls(9),db.prepare('INSERT INTO publication_wrangler_migrations(name) VALUES(?)').bind(files[9]!.name)]);
 await assert.rejects(apply);assert.deepEqual((await inspectPublicationRelease(db,files)).pending,[files[9]!.name]);
 assert.deepEqual((await applicationSnapshot(db,before)).tables,before.tables);
 await db.prepare('DROP TRIGGER publication_fixture_fail').run();await apply();assert.deepEqual((await inspectPublicationRelease(db,files)).pending,[]);
 const after=await applicationSnapshot(db,before);for(const [name,rows] of Object.entries(before.tables))if(!['catalog_migrations','publication_wrangler_migrations'].includes(name))assert.deepEqual(after.tables[name],rows,name);
 assert.equal(after.foreignKeyViolations,0);assert.equal(await db.prepare('SELECT count(*) AS n FROM publication_notifications').first<number>('n'),0);
 await assert.rejects(apply);await db.prepare('DROP TRIGGER publication_wrangler_checksum').run();await assert.rejects(()=>inspectPublicationRelease(db,files));
});

test('owner-only publication email test needs mailbox proof, sends no event, rate-limits fresh commands and retries one immutable delivery',async t=>{
 const r=await openLocalD1(false);t.after(r.close);await migrate(r.db);const db=r.db,now=new Date('2026-11-28T12:00:00Z'),user='usr_owner';
 await db.prepare("INSERT INTO private_users VALUES('usr_owner','Test owner','provider'),('usr_other','Other','provider')").run();
 await db.prepare('INSERT INTO provider_identities VALUES(?,?,?,?)').bind('https://accounts.google.com','test-owner',user,now.toISOString()).run();
 const env={EMAIL_DELIVERY_MODE:'resend',RESEND_API_KEY:'mock-only',EMAIL_ENCRYPTION_KEY:randomBytes(32).toString('base64url'),EMAIL_FROM:'Ouahad <no-reply@notify.ouahad.space>',EMAIL_OWNER_ADDRESSES:'owner@example.com',EMAIL_OWNER_USER_IDS:user,DISCOVERY_OWNER_USER_IDS:user};
 const config=publicationEmailConfig(env)!;assert.ok(config);assert.equal(publicationEmailConfig({...env,DISCOVERY_OWNER_USER_IDS:'usr_other'}),null);
 const command=randomUUID(),bodies:string[]=[],keys:string[]=[];let calls=0;
 const mock:typeof fetch=async(_input,init)=>{calls++;bodies.push(String(init?.body));keys.push(new Headers(init?.headers).get('Idempotency-Key')!);return calls===1?new Response('',{status:503}):Response.json({id:'test-provider-accepted'});};
 await assert.rejects(()=>sendPublicationTest(db,config,user,command,'ar',now,mock));assert.equal(calls,0);
 await db.prepare("INSERT INTO email_reminder_settings(user_id,delivery_email,verified_at,verification_kind,updated_at) VALUES(?,?,?,'mailbox-code',?)").bind(user,'owner@example.com',now.toISOString(),now.toISOString()).run();
 assert.equal((await sendPublicationTest(db,config,user,command,'ar',now,mock)).state,'retry_wait');assert.equal((await sendPublicationTest(db,config,user,randomUUID(),'en',now,mock)).state,'limited');
 assert.equal((await sendPublicationTest(db,config,user,command,'fr',new Date(now.getTime()+10000),mock)).state,'provider_accepted');
 await sendPublicationTest(db,config,user,command,'en',new Date(now.getTime()+20000),mock);assert.equal(calls,2);assert.equal(bodies[0],bodies[1]);assert.equal(keys[0],keys[1]);assert.match(bodies[0]!,/\[TEST\]/);assert.match(bodies[0]!,/rtl/);
 for(const name of ['editions','owner_actions','publication_notifications','automation_publications'])assert.equal(await db.prepare(`SELECT count(*) AS n FROM ${name}`).first<number>('n'),0,name);
 assert.equal(await db.prepare('SELECT count(*) AS n FROM email_deliveries').first<number>('n'),1);
 assert.equal(await db.prepare('SELECT enabled FROM automation_control').first<number>('enabled'),0);
 // Direct HTTP protection uses existing Google sessions, owner allowlist, Origin and CSRF.
 const origin='https://app.example',auth=authConfig({AUTH_MODE:'google',AUTH_ORIGIN:origin,GOOGLE_CLIENT_ID:'test',GOOGLE_CLIENT_SECRET:'test'},false);if(auth.mode!=='google')throw Error();
 const owner=await newSession(db,user,now,null,auth.policy),other=await newSession(db,'usr_other',now,null,auth.policy),desk={owners:[user],publicationEmail:config,publicationTestEnabled:true};
 const request=(account?:typeof owner,csrf=account?.session.csrf,confirm='send-one-owner-test',requestOrigin=origin)=>new Request(origin+'/admin/discovery/notification-test',{method:'POST',headers:{Origin:requestOrigin,...account?{Cookie:account.setCookie.split(';')[0]!}:{}},body:new URLSearchParams({command:randomUUID(),csrf:csrf??'',confirm})});
 for(const [req,status] of [[request(),401],[request(other),403],[request(owner,'wrong'),403],[request(owner,undefined,'no'),403],[request(owner,undefined,undefined,'https://evil.example'),403]] as const)assert.equal((await discoveryRoutes(req,db,auth,desk,()=>now))?.status,status);
 const off=await discoveryRoutes(request(owner),db,auth,{...desk,publicationTestEnabled:false},()=>now);assert.equal(off?.status,403);assert.equal(calls,2);
});
