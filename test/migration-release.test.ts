import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fixtureDatabase,applicationSnapshot,syntheticFixtureSql} from '../scripts/migration-fixture.ts';
import {DatabaseSync} from 'node:sqlite';
import {releaseMigrations,checkHistory,inspectRelease,writeReleasePack,journalSql,mirrorSql,migration8,sha,productionD1,productionName,assertDisposableIdentity,prepareRestoreSql} from '../src/migrations/wrangler-release.ts';
import {migrate} from '../src/local-d1.ts';

test('Wrangler release pack preserves 0008 bytes and all seven canonical checksums',async t=>{
 const runtime=await fixtureDatabase();t.after(runtime.close);const files=await releaseMigrations({historicalPack:true});assert.equal((await inspectRelease(runtime.db,files)).pending[0],migration8);
 const history=(await runtime.db.prepare('SELECT name,checksum FROM catalog_migrations ORDER BY name').all<{name:string;checksum:string}>()).results;assert.equal(checkHistory(history,files),'before');
 assert.throws(()=>checkHistory(history.slice(1),files));assert.throws(()=>checkHistory(history.map((r,n)=>n? r:{...r,checksum:'incorrect'}),files));
 const dir=await mkdtemp(resolve('.local/migration-release-unit-'));await writeReleasePack(dir,{id:'11111111-1111-4111-8111-111111111111',name:'ouahad-discovery-test',accountId:'a'.repeat(32)},files);
 const config=JSON.parse(await readFile(resolve(dir,'wrangler.json'),'utf8'));assert.equal(config.d1_databases[0].migrations_dir,'migrations');assert.equal(sha(await readFile(resolve(dir,'migrations',migration8))),files[7]!.bytesHash);
 await assert.rejects(()=>writeReleasePack(dir,{id:productionD1,name:'misnamed-staging',accountId:'a'.repeat(32)},files));
});

test('checksum mirror joins the migration transaction; a failing journal insert rolls back schema and ledger',async t=>{
 const runtime=await fixtureDatabase();t.after(runtime.close);const db=runtime.db,files=await releaseMigrations({historicalPack:true});await db.prepare(journalSql).run();await db.prepare(mirrorSql(files[7]!.checksum)).run();
 await db.prepare("CREATE TRIGGER fixture_fail AFTER INSERT ON discovery_wrangler_migrations BEGIN SELECT RAISE(ABORT,'expected fixture failure'); END").run();
 const before=await applicationSnapshot(db),text=await readFile(files[7]!.path,'utf8');const statements=text.split(/^-- statement-break\s*$/m).map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s));
 await assert.rejects(()=>db.batch([...statements,db.prepare('INSERT INTO discovery_wrangler_migrations(name) VALUES(?)').bind(migration8)]));assert.deepEqual(await applicationSnapshot(db),before);
 await db.prepare('DROP TRIGGER fixture_fail').run();await db.batch([...statements,db.prepare('INSERT INTO discovery_wrangler_migrations(name) VALUES(?)').bind(migration8)]);
 assert.equal((await inspectRelease(db,files)).state,'after');assert.deepEqual(await migrate(db),['0009_external_discovery.sql','0010_publication_automation.sql','0011_verification_runner.sql'],'0008 remains applied; only the new local intake migration runs');
 const after=await applicationSnapshot(db,before);for(const [name,row]of Object.entries(before.tables))if(!['catalog_migrations','discovery_wrangler_migrations'].includes(name))assert.deepEqual(after.tables[name],row,name);
 assert.equal(after.foreignKeyViolations,0);
 const stable=await applicationSnapshot(db);
 await assert.rejects(()=>db.batch([db.prepare("UPDATE email_reminder_settings SET language='fr'"),db.prepare("INSERT INTO discovery_wrangler_migrations(name) VALUES('0009_unapproved.sql')")]));
 assert.deepEqual(await applicationSnapshot(db),stable,'unapproved migration cannot change private preferences or ledger');
});

test('remote rehearsal guard rejects production and unrelated databases',()=>{
 assert.throws(()=>assertDisposableIdentity(productionD1,'ouahad-discovery-rehearsal-12345678-stage'));
 assert.throws(()=>assertDisposableIdentity('11111111-1111-4111-8111-111111111111',productionName));
 assert.throws(()=>assertDisposableIdentity('11111111-1111-4111-8111-111111111111','hidden-data'));
 assert.throws(()=>assertDisposableIdentity('invalid','ouahad-discovery-rehearsal-12345678-stage'));
 assert.doesNotThrow(()=>assertDisposableIdentity('11111111-1111-4111-8111-111111111111','ouahad-discovery-rehearsal-12345678-stage'));
});

test('restore preparation handles quoted semicolons and forward foreign keys without replaying triggers',()=>{
 const raw=`PRAGMA defer_foreign_keys=TRUE;
 CREATE TABLE child(id INTEGER PRIMARY KEY,parent_id INTEGER REFERENCES parent(id),text TEXT);
 INSERT INTO child VALUES(1,1,'quoted; text '' kept');
 CREATE TABLE parent(id INTEGER PRIMARY KEY); INSERT INTO parent VALUES(1);
 CREATE TABLE audit(id INTEGER PRIMARY KEY); CREATE TRIGGER log_insert AFTER INSERT ON child BEGIN INSERT INTO audit VALUES(NEW.id); END;
 INSERT INTO audit VALUES(1);`;
 const prepared=prepareRestoreSql(raw),db=new DatabaseSync(':memory:');try{db.exec('PRAGMA foreign_keys=ON;BEGIN;'+prepared+'COMMIT;');assert.equal(db.prepare('SELECT text FROM child').get()!.text,"quoted; text ' kept");assert.equal(db.prepare('SELECT count(*) AS n FROM audit').get()!.n,1);assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);}finally{db.close();}
 assert.throws(()=>prepareRestoreSql('ATTACH DATABASE other;'));assert.throws(()=>prepareRestoreSql('PRAGMA foreign_keys=OFF;CREATE TABLE unsafe(id);'));
});

test('synthetic legacy export restores cyclic edition heads without disabling foreign keys',async t=>{
 const runtime=await fixtureDatabase();t.after(runtime.close);const native=new DatabaseSync(':memory:');t.after(()=>native.close());native.exec('PRAGMA foreign_keys=ON;'+await syntheticFixtureSql(runtime.db));
 assert.equal(native.prepare('SELECT count(*) AS n FROM editions').get()!.n,10);assert.deepEqual(native.prepare('PRAGMA foreign_key_check').all(),[]);assert.equal(native.prepare('SELECT count(*) AS n FROM catalog_migrations').get()!.n,7);
});
