import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fixtureDatabase,applicationSnapshot} from '../scripts/migration-fixture.ts';
import {journalSql,mirrorSql} from '../src/migrations/wrangler-release.ts';
import {externalJournalSql,externalMirrorSql} from '../src/migrations/external-release.ts';
import {publicationJournalSql,publicationMirrorSql} from '../src/migrations/publication-release.ts';
import {verificationReleaseFiles,inspectVerificationRelease,writeVerificationPack,verificationJournalSql,verificationMirrorSql} from '../src/migrations/verification-release.ts';
import {isPublicAddress,dnsDecision} from '../src/verification/public-fetch.ts';

test('0011-only native D1 migration preserves prior rows, journals atomically, and rejects failed, repeated or partial states',async t=>{
 const r=await fixtureDatabase();t.after(r.close);const db=r.db,files=await verificationReleaseFiles(),sqls=async(i:number)=>(await readFile(files[i]!.path,'utf8')).split(/^-- statement-break\s*$/m).filter(s=>s.trim()).map(s=>db.prepare(s));
 for(const [i,journal,mirror,name]of [[7,journalSql,mirrorSql,'discovery_wrangler_migrations'],[8,externalJournalSql,externalMirrorSql,'external_wrangler_migrations'],[9,publicationJournalSql,publicationMirrorSql,'publication_wrangler_migrations']] as const){await db.prepare(journal).run();await db.prepare(mirror(files[i]!.checksum)).run();await db.batch([...await sqls(i),db.prepare(`INSERT INTO ${name}(name) VALUES(?)`).bind(files[i]!.name)]);}
 assert.deepEqual((await inspectVerificationRelease(db,files)).pending,[files[10]!.name]);
 await db.prepare(verificationJournalSql).run();await db.prepare(verificationMirrorSql(files[10]!.checksum)).run();const before=await applicationSnapshot(db);
 const migration=async()=>db.batch([...await sqls(10),db.prepare('INSERT INTO verification_wrangler_migrations(name) VALUES(?)').bind(files[10]!.name)]);
 await db.prepare("CREATE TRIGGER verification_fixture_fail AFTER INSERT ON verification_wrangler_migrations BEGIN SELECT RAISE(ABORT,'isolated rollback'); END").run();await assert.rejects(migration);
 assert.deepEqual((await inspectVerificationRelease(db,files)).pending,[files[10]!.name]);assert.deepEqual((await applicationSnapshot(db,before)).tables,before.tables);
 await db.prepare('DROP TRIGGER verification_fixture_fail').run();await migration();assert.deepEqual((await inspectVerificationRelease(db,files)).pending,[]);
 const after=await applicationSnapshot(db,before);for(const [name,rows]of Object.entries(before.tables))if(!['catalog_migrations','verification_wrangler_migrations'].includes(name))assert.deepEqual(after.tables[name],rows,name);
 assert.equal(after.foreignKeyViolations,0);await assert.rejects(migration);assert.equal(await db.prepare('SELECT count(*) AS n FROM verification_runner_results').first('n'),0);
 const folder=await mkdtemp(resolve('.local/verification-pack-test-')),config=await writeVerificationPack(folder,files);assert.deepEqual(await readdir(resolve(folder,'migrations')),[files[10]!.name]);assert.equal(JSON.parse(await readFile(config,'utf8')).d1_databases[0].database_id,'eee8ef16-7e86-474a-bc4f-c6a9c95c8989');
 await db.prepare('DROP TRIGGER verification_wrangler_checksum').run();await assert.rejects(()=>inspectVerificationRelease(db,files));
});

test('hosted DNS correction permits public 192.0.66.2 while refusing unsafe CIDRs and mixed answers',()=>{
 assert.equal(isPublicAddress('192.0.66.2'),true);
 for(const ip of ['192.0.0.9','192.0.2.1','192.168.1.1','192.88.99.1','169.254.169.254','100.64.1.1','198.18.0.1','2001:db8::1','2001:0000::1','2002::1','::ffff:192.168.1.1'])assert.equal(isPublicAddress(ip),false,ip);
 const decision=dnsDecision('github.blog',[{address:'192.0.66.2',family:4},{address:'127.0.0.1',family:4}]);assert.equal(decision.decision,'blocked');assert.equal(decision.blockedCount,1);assert.deepEqual(decision.publicAddresses,['192.0.66.2']);
});
