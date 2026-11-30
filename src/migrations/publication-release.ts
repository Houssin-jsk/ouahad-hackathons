import {readFile,readdir,mkdir,copyFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {unstable_splitSqlQuery} from 'wrangler';
import type {Database} from '../local-d1.ts';
import {externalReleaseFiles,inspectExternalRelease} from './external-release.ts';
import {sha,productionD1,productionName,type Migration} from './wrangler-release.ts';
export const publicationMigration='0010_publication_automation.sql',publicationJournal='publication_wrangler_migrations',publicationMirror='publication_wrangler_checksum';
export const publicationJournalSql=`CREATE TABLE ${publicationJournal} (id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT UNIQUE,applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)`;
export function publicationMirrorSql(checksum:string){if(!/^[a-f0-9]{64}$/.test(checksum))throw Error('Invalid checksum');return `CREATE TRIGGER ${publicationMirror} AFTER INSERT ON ${publicationJournal} BEGIN SELECT CASE WHEN NEW.name <> '${publicationMigration}' THEN RAISE(ABORT,'Only migration 0010 is approved for this transport') END; INSERT INTO catalog_migrations(name,checksum) VALUES(NEW.name,'${checksum}'); END`;}
const normalized=(s:string)=>s.replace(/"([a-z_][a-z0-9_]*)"/gi,'$1').replace(/\s+/g,' ').trim().replace(/;$/,'');
export async function publicationReleaseFiles({historicalPack=false}={}){
 const base=await externalReleaseFiles({historicalPack:true}),names=(await readdir('migrations')).filter(n=>/^\d+_.+\.sql$/.test(n)&&(!historicalPack||[...base.map(f=>f.name),publicationMigration].includes(n))).sort();
 if(JSON.stringify(names)!==JSON.stringify([...base.map(f=>f.name),publicationMigration]))throw Error('Unexpected migration set');
 const path=resolve('migrations',publicationMigration),bytes=await readFile(path);return [...base,{name:publicationMigration,checksum:sha(bytes.toString('utf8').replace(/\r\n/g,'\n')),bytesHash:sha(bytes),path}];
}
export async function inspectPublicationRelease(db:Database,files:Migration[]){
 const history=(await db.prepare('SELECT name,checksum FROM catalog_migrations ORDER BY name').all<{name:string;checksum:string}>()).results;
 if(![9,10].includes(history.length)||history.some((h,i)=>h.name!==files[i]?.name||h.checksum!==files[i]?.checksum))throw Error('0010 prerequisite/history mismatch');
 // Validate frozen 0008/0009 journals without weakening their release tools.
 const historical:Database={prepare:sql=>db.prepare(sql==='SELECT name,checksum FROM catalog_migrations ORDER BY name'?"SELECT name,checksum FROM catalog_migrations WHERE name!='0010_publication_automation.sql' ORDER BY name":sql),batch:s=>db.batch(s)};
 const prior=await inspectExternalRelease(historical,files.slice(0,9));if(!prior.after)throw Error('0009 prerequisite missing');
 const after=history.length===10,schema=(await db.prepare("SELECT name,type,sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY name").all<{name:string;type:string;sql:string}>()).results;
 const table=schema.find(s=>s.name===publicationJournal),trigger=schema.find(s=>s.name===publicationMirror);
 if(table&&normalized(table.sql)!==normalized(publicationJournalSql)||trigger&&normalized(trigger.sql)!==normalized(publicationMirrorSql(files[9]!.checksum)))throw Error('0010 transport discrepancy');
 const tracked=table?(await db.prepare(`SELECT name FROM ${publicationJournal} ORDER BY id`).all<{name:string}>()).results:[];
 if(after?tracked.length!==1||tracked[0]!.name!==publicationMigration||!trigger:tracked.length!==0)throw Error('0010 journal disagreement');
 const reference=new DatabaseSync(':memory:');try{
  for(const f of files.slice(0,after?10:9))for(const sql of unstable_splitSqlQuery((await readFile(f.path,'utf8')).replace(/^-- statement-break\s*$/gm,'')))reference.exec(sql);
  const expected=reference.prepare('SELECT name,sql FROM sqlite_master WHERE sql IS NOT NULL').all() as {name:string;sql:string}[];
  const changed=['email_deliveries','email_budget_reservations','email_deliveries_due','email_deliveries_owner',...after?expected.filter(s=>/^(?:automation_|publication_|owner_publication_tests|capture_new_publication)/.test(s.name)).map(s=>s.name):[]];
  for(const name of changed){const a=schema.find(s=>s.name===name),e=expected.find(s=>s.name===name);if(!a||!e||normalized(a.sql)!==normalized(e.sql))throw Error('0010 schema discrepancy: '+name);}
  if(!after&&schema.some(s=>/^(?:automation_|publication_notifications|publication_notification_outbox|owner_publication_tests|capture_new_publication)/.test(s.name)))throw Error('Partial 0010 schema detected');
  if(schema.some(s=>s.name.endsWith('_v10')))throw Error('Temporary 0010 tables found');
 }finally{reference.close();}
 return {after,pending:after?[]:[publicationMigration],history,journalReady:!!table,mirrorReady:!!trigger};
}
export async function writePublicationPack(folder:string,files:Migration[]){
 await mkdir(resolve(folder,'migrations'),{recursive:true});await copyFile(files[9]!.path,resolve(folder,'migrations',publicationMigration));if(sha(await readFile(resolve(folder,'migrations',publicationMigration)))!==files[9]!.bytesHash)throw Error('Migration copy changed');
 const config={name:'ouahad-publication-migration-tool',account_id:'d3403626f6382d917bac34c5281ce279',compatibility_date:'2026-11-17',d1_databases:[{binding:'MIGRATION_DB',database_name:productionName,database_id:productionD1,migrations_dir:'migrations',migrations_table:publicationJournal}]};
 await writeFile(resolve(folder,'wrangler.json'),JSON.stringify(config,null,2));await writeFile(resolve(folder,'journal.sql'),publicationJournalSql+';');await writeFile(resolve(folder,'mirror.sql'),publicationMirrorSql(files[9]!.checksum)+';');return resolve(folder,'wrangler.json');
}
