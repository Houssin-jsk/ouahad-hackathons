// Additive 0011-only Wrangler release. Earlier release transports remain frozen.
import {readFile,readdir,mkdir,copyFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {unstable_splitSqlQuery} from 'wrangler';
import type {Database} from '../local-d1.ts';
import {publicationReleaseFiles,inspectPublicationRelease} from './publication-release.ts';
import {sha,productionD1,productionName,type Migration} from './wrangler-release.ts';
export const verificationMigration='0011_verification_runner.sql',verificationJournal='verification_wrangler_migrations',verificationMirror='verification_wrangler_checksum';
export const verificationJournalSql=`CREATE TABLE ${verificationJournal} (id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT UNIQUE,applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)`;
export function verificationMirrorSql(checksum:string){if(!/^[a-f0-9]{64}$/.test(checksum))throw Error('Invalid checksum');return `CREATE TRIGGER ${verificationMirror} AFTER INSERT ON ${verificationJournal} BEGIN SELECT CASE WHEN NEW.name <> '${verificationMigration}' THEN RAISE(ABORT,'Only migration 0011 is approved for this transport') END; INSERT INTO catalog_migrations(name,checksum) VALUES(NEW.name,'${checksum}'); END`;}
const normalized=(s:string)=>s.replace(/"([a-z_][a-z0-9_]*)"/gi,'$1').replace(/\s+/g,' ').trim().replace(/;$/,'');
export async function verificationReleaseFiles(){
 const prior=await publicationReleaseFiles({historicalPack:true}),names=(await readdir('migrations')).filter(n=>/^\d+_.+\.sql$/.test(n)).sort();
 if(JSON.stringify(names)!==JSON.stringify([...prior.map(f=>f.name),verificationMigration]))throw Error('Unexpected migration set');
 const path=resolve('migrations',verificationMigration),bytes=await readFile(path);return [...prior,{name:verificationMigration,checksum:sha(bytes.toString('utf8').replace(/\r\n/g,'\n')),bytesHash:sha(bytes),path}];
}
export async function inspectVerificationRelease(db:Database,files:Migration[]){
 const history=(await db.prepare('SELECT name,checksum FROM catalog_migrations ORDER BY name').all<{name:string;checksum:string}>()).results;
 if(![10,11].includes(history.length)||history.some((h,i)=>h.name!==files[i]?.name||h.checksum!==files[i]?.checksum))throw Error('0011 prerequisite/history mismatch');
 const historical:Database={prepare:sql=>db.prepare(sql.startsWith('SELECT name,checksum FROM catalog_migrations')?sql.replace('FROM catalog_migrations',"FROM (SELECT * FROM catalog_migrations WHERE name!='0011_verification_runner.sql')"):sql),batch:s=>db.batch(s)};
 if(!(await inspectPublicationRelease(historical,files.slice(0,10))).after)throw Error('0010 prerequisite missing');
 const after=history.length===11,schema=(await db.prepare("SELECT name,type,sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY name").all<{name:string;type:string;sql:string}>()).results;
 const table=schema.find(s=>s.name===verificationJournal),trigger=schema.find(s=>s.name===verificationMirror);
 if(table&&normalized(table.sql)!==normalized(verificationJournalSql)||trigger&&normalized(trigger.sql)!==normalized(verificationMirrorSql(files[10]!.checksum)))throw Error('0011 transport discrepancy');
 const tracked=table?(await db.prepare(`SELECT name FROM ${verificationJournal} ORDER BY id`).all<{name:string}>()).results:[];
 if(after?tracked.length!==1||tracked[0]!.name!==verificationMigration||!trigger:tracked.length!==0)throw Error('0011 journal disagreement');
 const reference=new DatabaseSync(':memory:');try{
  for(const sql of unstable_splitSqlQuery((await readFile(files[10]!.path,'utf8')).replace(/^-- statement-break\s*$/gm,'')))reference.exec(sql);
  const expected=reference.prepare("SELECT name,sql FROM sqlite_master WHERE sql IS NOT NULL").all() as {name:string;sql:string}[];
  for(const e of expected){const actual=schema.find(s=>s.name===e.name);if(after?!actual||normalized(actual.sql)!==normalized(e.sql):!!actual)throw Error('0011 schema/history discrepancy: '+e.name);}
  if(schema.some(s=>s.name.startsWith('verification_runner_')&&!expected.some(e=>e.name===s.name)))throw Error('Unexpected verification schema');
 }finally{reference.close();}
 if((await db.prepare('PRAGMA foreign_key_check').all()).results.length)throw Error('Foreign-key violations');
 return {after,pending:after?[]:[verificationMigration],history,journalReady:!!table,mirrorReady:!!trigger};
}
export async function writeVerificationPack(folder:string,files:Migration[]){
 await mkdir(resolve(folder,'migrations'),{recursive:true});await copyFile(files[10]!.path,resolve(folder,'migrations',verificationMigration));if(sha(await readFile(resolve(folder,'migrations',verificationMigration)))!==files[10]!.bytesHash)throw Error('Migration copy changed');
 const config={name:'ouahad-verification-migration-tool',account_id:'d3403626f6382d917bac34c5281ce279',compatibility_date:'2026-11-17',d1_databases:[{binding:'MIGRATION_DB',database_name:productionName,database_id:productionD1,migrations_dir:'migrations',migrations_table:verificationJournal}]};
 await writeFile(resolve(folder,'wrangler.json'),JSON.stringify(config,null,2));await writeFile(resolve(folder,'journal.sql'),verificationJournalSql+';');await writeFile(resolve(folder,'mirror.sql'),verificationMirrorSql(files[10]!.checksum)+';');return resolve(folder,'wrangler.json');
}
