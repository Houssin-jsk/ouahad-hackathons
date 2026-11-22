// Explicit opt-in remote rehearsal. Creates only two small disposable D1 databases;
// refuses production IDs/names before every SQL write, migration, export or restore.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createRequire} from 'node:module';
import {dirname,resolve} from 'node:path';
import {mkdir,readFile,writeFile,mkdtemp} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {openRemoteD1} from '../src/remote-d1.ts';
import {migrate} from '../src/local-d1.ts';
import {fixtureDatabase,applicationSnapshot,syntheticFixtureSql,fixtureSnapshotFromSql} from './migration-fixture.ts';
import {releaseMigrations,inspectRelease,writeReleasePack,productionD1,migration8,journal,mirror,sha,wranglerVersion,assertDisposableIdentity,prepareRestoreSql} from '../src/migrations/wrangler-release.ts';

const args=process.argv.slice(2);if(args[0]!=='--create-disposable-staging'||!(args.length===1||args.length===3&&args[1]==='--resume'))throw new Error('Use --create-disposable-staging [--resume <run-folder>] explicitly. This script never migrates production.');
const execute=promisify(execFile),require=createRequire(import.meta.url),root=resolve('.local/remote-migration-review');await mkdir(root,{recursive:true});
const folder=args[2]?resolve(args[2]):await mkdtemp(resolve(root,'run-')),files=await releaseMigrations();assert.ok(folder.startsWith(root+'\\')||folder.startsWith(root+'/'));
const cfPkg=require.resolve('cf/package.json'),cfMeta=JSON.parse(await readFile(cfPkg,'utf8'));
const cf=resolve(dirname(cfPkg),cfMeta.bin.cf),wrangler=resolve('node_modules/wrangler/bin/wrangler.js');
const auth=JSON.parse((await execute(process.execPath,[wrangler,'whoami','--json'],{windowsHide:true})).stdout);
const cfAuth=JSON.parse((await execute(process.execPath,[cf,'auth','whoami'],{windowsHide:true})).stdout);
assert.equal(auth.loggedIn,true);assert.equal(cfAuth.authenticated,true);
const accounts=(auth.accounts as {id:string}[]).map(a=>a.id).filter(id=>(cfAuth.accounts as {id:string}[]).some(a=>a.id===id));assert.equal(accounts.length,1,'Require exactly one verified common account');const accountId=accounts[0]!;
assert.ok((auth.tokenPermissions as string[]).includes('d1:write'));assert.equal((await execute(process.execPath,[wrangler,'--version'],{windowsHide:true})).stdout.trim(),wranglerVersion);
if(process.env.CLOUDFLARE_ACCOUNT_ID&&process.env.CLOUDFLARE_ACCOUNT_ID!==accountId)throw new Error('Account shell override disagrees with authenticated target.');
const env={...process.env,CLOUDFLARE_ACCOUNT_ID:accountId,CI:'true',WRANGLER_SEND_METRICS:'false',NO_COLOR:'1'};
let sequence=0;
async function cli(bin:string,args:string[],label:string,mayFail=false){
 let stdout='',stderr='',exit=0;try{({stdout,stderr}=await execute(process.execPath,[bin,...args],{env,cwd:folder,windowsHide:true,maxBuffer:16*1024*1024}));}catch(error){const e=error as {stdout?:string;stderr?:string;code?:number};stdout=e.stdout??'';stderr=e.stderr??'';exit=typeof e.code==='number'?e.code:1;}
 const record={label,args,exit,stdoutHash:sha(stdout),stderrHash:sha(stderr),expectedFailureObserved:/expected-staging-rollback|UNIQUE constraint failed/.test(stdout+stderr)};
 await writeFile(resolve(folder,`${++sequence}-${label}.json`),JSON.stringify(record,null,2));console.log(`${label}: exit ${exit}`);
 if(exit&&!mayFail)throw new Error(`Command failed at ${label}; no provider payload, credential or private row was printed.`);
 return {stdout,stderr,...record};
}
type Target={id:string;name:string;config:string};const resources:Target[]=args[2]?JSON.parse(await readFile(resolve(folder,'resources.json'),'utf8')).resources:[];
async function assertStaging(target:Target){
 assertDisposableIdentity(target.id,target.name);
 const meta=JSON.parse((await cli(cf,['d1','get',target.id],'verify-target')).stdout);assert.equal(meta.uuid,target.id);assert.equal(meta.name,target.name);
 const config=JSON.parse(await readFile(target.config,'utf8'));assert.equal(config.account_id,accountId);assert.equal(config.d1_databases.length,1);assert.equal(config.d1_databases[0].database_id,target.id);assert.equal(config.d1_databases[0].database_name,target.name);
 console.log(`Verified disposable target ${target.id} (${target.name}); production excluded.`);
}
async function writeCommand(target:Target,args:string[],label:string,mayFail=false){await assertStaging(target);return cli(wrangler,[...args,'--config',target.config],label,mayFail);}
async function create(suffix:string){
 const existing=JSON.parse((await cli(cf,['d1','list','--per-page','100'],'database-count')).stdout);assert.ok(existing.length<5,'Rehearsal safety cap: keep at most five total databases, within the published Free allowance');
 const name='ouahad-discovery-rehearsal-'+randomUUID().slice(0,8)+'-'+suffix;
 await cli(cf,['d1','create','--name',name,'--dry-run'],'create-preview');const meta=JSON.parse((await cli(cf,['d1','create','--name',name],'create-disposable')).stdout);
 assert.notEqual(meta.uuid,productionD1);assert.equal(meta.name,name);
 const config=await writeReleasePack(resolve(folder,suffix),{id:meta.uuid,name,accountId},files);const target={id:meta.uuid,name,config};resources.push(target);await writeFile(resolve(folder,'resources.json'),JSON.stringify({accountId,resources},null,2));await assertStaging(target);return target;
}
async function sql(target:Target,text:string,label:string){const path=resolve(folder,label+'.sql');await writeFile(path,text);return writeCommand(target,['d1','execute',target.name,'--remote','--file',path,'--yes'],label);}
async function snapshot(target:Target,reference?:Awaited<ReturnType<typeof applicationSnapshot>>){const r=await openRemoteD1(target.id);try{return await applicationSnapshot(r.db,reference);}finally{await r.close();}}
async function inspection(target:Target){const r=await openRemoteD1(target.id);try{return await inspectRelease(r.db,files);}finally{await r.close();}}
async function apply(target:Target,label:string,mayFail=false){return writeCommand(target,['d1','migrations','apply',target.name,'--remote','--force'],label,mayFail);}

// Production preflight is read-only; Wrangler is never pointed at production by this runner.
const production=await openRemoteD1(productionD1);let productionBefore;
try{productionBefore=await inspectRelease(production.db,files);assert.equal(productionBefore.state,'before');assert.deepEqual(productionBefore.pending,[migration8]);}finally{await production.close();}
await writeFile(resolve(folder,'production-readonly-preflight.json'),JSON.stringify({checkedAt:new Date().toISOString(),databaseId:productionD1,history:productionBefore.history,pending:productionBefore.pending},null,2));
const stage=resources[0]??await create('stage');await assertStaging(stage);let baselineSql:string;
const existing=await snapshot(stage);
if(Object.keys(existing.tables).length){
 baselineSql=await readFile(resolve(folder,'restore-synthetic-legacy.sql'),'utf8');
 if((await inspection(stage)).state==='after'){
  // Never guess a checkpoint from wall-clock times, CLI logs or filesystem timestamps.
  const checkpoint=JSON.parse(await readFile(resolve(folder,'pre-migration-bookmark.json'),'utf8'));assert.ok(checkpoint.bookmark,'An exact saved recovery bookmark is required.');
  await writeCommand(stage,['d1','time-travel','restore',stage.name,'--bookmark',checkpoint.bookmark,'--json'],'recover-interrupted-rehearsal');assert.equal((await inspection(stage)).state,'before');
 }
}else{
 const fixture=await fixtureDatabase();try{baselineSql=await syntheticFixtureSql(fixture.db);}finally{await fixture.close();}
 assert.ok(Buffer.byteLength(baselineSql)<500_000,'Keep fixture within a small Free-tier rehearsal');await sql(stage,baselineSql,'restore-synthetic-legacy');
}
const baseline=fixtureSnapshotFromSql(baselineSql),currentLegacy=await snapshot(stage,baseline);assert.deepEqual(currentLegacy.tables,baseline.tables);
// Deliberate interrupted setup: create journal, stop before mirror, verify and resume.
if(!(await inspection(stage)).journalReady)await writeCommand(stage,['d1','execute',stage.name,'--remote','--file',resolve(dirname(stage.config),'journal.sql'),'--yes'],'prepare-journal');
if((await inspection(stage)).mirrorReady)await sql(stage,'DROP TRIGGER '+mirror+';','simulate-interrupted-mirror-setup');
assert.equal((await inspection(stage)).mirrorReady,false);
await writeCommand(stage,['d1','execute',stage.name,'--remote','--file',resolve(dirname(stage.config),'mirror.sql'),'--yes'],'resume-checksum-mirror');
await sql(stage,'DROP TRIGGER IF EXISTS staging_force_failure;','clean-disposable-fault');
const preMigration=await snapshot(stage),backup=resolve(folder,'staging-0007-backup-'+randomUUID().slice(0,8)+'.sql');
const prePoint=JSON.parse((await cli(wrangler,['d1','time-travel','info',stage.name,'--json','--config',stage.config],'pre-migration-bookmark')).stdout);await writeFile(resolve(folder,'pre-migration-bookmark.json'),JSON.stringify(prePoint));
await writeCommand(stage,['d1','export',stage.name,'--remote','--compatibility','d1','--output',backup,'--skip-confirmation'],'export-pre-migration-backup');
const pending=await cli(wrangler,['d1','migrations','list',stage.name,'--remote','--config',stage.config],'list-only-0008');assert.ok(pending.stdout.includes(migration8));assert.ok(!/000[1-7]_.*\.sql/.test(pending.stdout));
await sql(stage,"CREATE TRIGGER staging_force_failure AFTER INSERT ON "+journal+" BEGIN SELECT RAISE(ABORT,'expected-staging-rollback'); END;",'inject-journal-failure');
const beforeFailure=await snapshot(stage),failed8=await apply(stage,'fail-unchanged-0008',true);assert.notEqual(failed8.exit,0);assert.ok(failed8.expectedFailureObserved);assert.deepEqual(await snapshot(stage),beforeFailure,'0008 DDL, evidence backfill and both ledgers must roll back together');
assert.equal((await inspection(stage)).state,'before');await sql(stage,'DROP TRIGGER staging_force_failure;','remove-disposable-fault');
await apply(stage,'apply-unchanged-0008');assert.equal((await inspection(stage)).state,'after');
const projected=await snapshot(stage,baseline);for(const [name,record]of Object.entries(baseline.tables))if(name!=='catalog_migrations')assert.deepEqual(projected.tables[name],record,name+' legacy rows preserved');assert.equal(projected.foreignKeyViolations,0);
const after8=await snapshot(stage);await apply(stage,'resume-after-lost-ack');assert.deepEqual(await snapshot(stage),after8,'resume must be a no-op');
await assertStaging(stage);const oldRunner=await openRemoteD1(stage.id);try{assert.deepEqual(await migrate(oldRunner.db),[]);}finally{await oldRunner.close();}
// A separate failing fixture changes existing rows and fails on a late runtime constraint.
const faultFolder=resolve(folder,'fault');await writeReleasePack(faultFolder,{id:stage.id,name:stage.name,accountId},files);
const faultConfig=JSON.parse(await readFile(resolve(faultFolder,'wrangler.json'),'utf8'));faultConfig.d1_databases[0].migrations_dir='fault-migrations';await writeFile(resolve(faultFolder,'wrangler.json'),JSON.stringify(faultConfig));await mkdir(resolve(faultFolder,'fault-migrations'),{recursive:true});
await writeFile(resolve(faultFolder,'fault-migrations','0009_disposable_failure.sql'),"UPDATE private_entries SET snapshot=json_set(snapshot,'$.title','SHOULD ROLL BACK') WHERE user_id='usr_migration_owner';\nCREATE TABLE staging_rollback_probe(id INTEGER PRIMARY KEY);\nINSERT INTO staging_rollback_probe VALUES(1);\nINSERT INTO staging_rollback_probe VALUES(1);\n");
const faultTarget={...stage,config:resolve(faultFolder,'wrangler.json')};const failed9=await apply(faultTarget,'fail-late-dml-and-ddl',true);assert.notEqual(failed9.exit,0);assert.ok(failed9.expectedFailureObserved);assert.deepEqual(await snapshot(stage),after8);
// Restore an actual Wrangler SQL export into a second explicitly verified remote database.
const recovery=resources[1]??await create('restore');await assertStaging(recovery);assert.equal(Object.keys((await snapshot(recovery)).tables).length,0,'Recovery target must be empty; never overwrite existing rows.');
const restoreFile=resolve(folder,'prepared-restore-'+randomUUID().slice(0,8)+'.sql');await writeFile(restoreFile,prepareRestoreSql(await readFile(backup,'utf8')));
await writeCommand(recovery,['d1','execute',recovery.name,'--remote','--file',restoreFile,'--yes'],'restore-export-on-second-remote-db');
const restored=await snapshot(recovery);assert.deepEqual(restored.tables,preMigration.tables);assert.equal(restored.foreignKeyViolations,0);assert.deepEqual(restored.schema.map(s=>[s.name,s.type]),preMigration.schema.map(s=>[s.name,s.type]));assert.equal((await inspection(recovery)).state,'before');
// Verify actual point-in-time recovery too; never target a production UUID.
const point=JSON.parse((await cli(wrangler,['d1','time-travel','info',stage.name,'--json','--config',stage.config],'read-recovery-bookmark')).stdout);
assert.ok(point.bookmark);await sql(stage,"UPDATE private_entries SET snapshot=json_set(snapshot,'$.title','DISPOSABLE RECOVERY MARKER') WHERE user_id='usr_migration_owner';",'simulate-disposable-damage');assert.notDeepEqual((await snapshot(stage)).tables,after8.tables);
await writeCommand(stage,['d1','time-travel','restore',stage.name,'--bookmark',point.bookmark,'--json'],'restore-staging-bookmark');assert.deepEqual((await snapshot(stage)).tables,after8.tables);
const productionEnd=await openRemoteD1(productionD1);try{const check=await inspectRelease(productionEnd.db,files);assert.deepEqual(check.history,productionBefore.history);assert.equal(check.state,'before');}finally{await productionEnd.close();}
const report={finishedAt:new Date().toISOString(),accountId,wranglerVersion,resources,productionReadOnly:true,productionPending:[migration8],unchangedMigrationBytesHash:files[7]!.bytesHash,baseline:baseline.tables,rollback8:true,rollbackDmlDdl:true,legacyRowsPreserved:true,interruptedSetupRecovered:true,lostAcknowledgementResumeNoOp:true,oldRunnerNoOp:true,foreignKeyViolations:0,export:{schemaVersion:7,path:backup,sha256:sha(await readFile(backup)),restoreFile,restoreSha256:sha(await readFile(restoreFile)),remoteRestoreMatches:true},timeTravelRestored:true};
await writeFile(resolve(folder,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({verified:true,report:resolve(folder,'report.json'),resources}));
