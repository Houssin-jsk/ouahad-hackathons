// Separately approved additive 0009 release. The validated 0008 transport stays frozen.
import {readFile,readdir,mkdir,copyFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import type {Database} from '../local-d1.ts';
import {releaseMigrations,migrationNames,sha,journal,mirror,journalSql,mirrorSql,productionD1,productionName,type Migration} from './wrangler-release.ts';
export const migration9='0009_external_discovery.sql',externalJournal='external_wrangler_migrations',externalMirror='external_wrangler_checksum';
export const externalJournalSql=`CREATE TABLE ${externalJournal} (id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT UNIQUE,applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)`;
export function externalMirrorSql(checksum:string){if(!/^[a-f0-9]{64}$/.test(checksum))throw new Error('Invalid checksum');return `CREATE TRIGGER ${externalMirror} AFTER INSERT ON ${externalJournal} BEGIN SELECT CASE WHEN NEW.name <> '${migration9}' THEN RAISE(ABORT,'Only migration 0009 is approved for this transport') END; INSERT INTO catalog_migrations(name,checksum) VALUES(NEW.name,'${checksum}'); END`;}
export async function externalReleaseFiles({historicalPack=false}={}){const folder=new URL('../../migrations/',import.meta.url),names=(await readdir(folder)).filter(n=>/^\d+_.+\.sql$/.test(n)&&(!historicalPack||[...migrationNames,migration9].includes(n as typeof migration9))).sort();if(JSON.stringify(names)!==JSON.stringify([...migrationNames,migration9]))throw new Error('Unexpected migration set');const bytes=await readFile(new URL(migration9,folder));return [...await releaseMigrations({historicalPack:true}),{name:migration9,checksum:sha(bytes.toString('utf8').replace(/\r\n/g,'\n')),bytesHash:sha(bytes),path:fileURLToPath(new URL(migration9,folder))}];}
const normalized=(s:string)=>s.replace(/\s+/g,' ').trim().replace(/;$/,'');
export async function inspectExternalRelease(db:Database,files:Migration[]){
 const history=(await db.prepare('SELECT name,checksum FROM catalog_migrations ORDER BY name').all<{name:string;checksum:string}>()).results;
 if(![8,9].includes(history.length)||history.some((r,n)=>r.name!==files[n]?.name||r.checksum!==files[n]?.checksum))throw new Error('0009 prerequisite/history mismatch');
 const schema=(await db.prepare("SELECT name,type,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT GLOB '_cf_*' ORDER BY name").all<{name:string;type:string;sql:string}>()).results;
 if((await db.prepare('PRAGMA foreign_key_check').all()).results.length)throw new Error('Foreign-key violations');
 for(const [name,definition,type] of [[journal,journalSql,'table'],[mirror,mirrorSql(files[7]!.checksum),'trigger']] as const){const s=schema.find(s=>s.name===name);if(!s||s.type!==type||normalized(s.sql)!==normalized(definition))throw new Error('0008 transport discrepancy');}
 const old=(await db.prepare(`SELECT name FROM ${journal} ORDER BY id`).all<{name:string}>()).results;if(old.length!==1||old[0]!.name!==files[7]!.name)throw new Error('0008 journal discrepancy');
 const after=history.length===9,table=schema.find(s=>s.name===externalJournal),trigger=schema.find(s=>s.name===externalMirror);
 if(table&&(table.type!=='table'||normalized(table.sql)!==normalized(externalJournalSql))||trigger&&(trigger.type!=='trigger'||normalized(trigger.sql)!==normalized(externalMirrorSql(files[8]!.checksum))))throw new Error('0009 transport discrepancy');
 const tracked=table?(await db.prepare(`SELECT name FROM ${externalJournal} ORDER BY id`).all<{name:string}>()).results:[];if(after?tracked.length!==1||tracked[0]!.name!==migration9||!trigger:tracked.length!==0)throw new Error('0009 journal disagreement');
 const expected=(await readFile(files[8]!.path,'utf8')).split(/^-- statement-break\s*$/m).map(s=>s.replace(/^--[^\n]*(?:\n|$)/gm,'').trim()).filter(Boolean);
 for(const sql of expected){const match=/^CREATE (TABLE|INDEX) (\w+)/.exec(sql)!;const actual=schema.find(s=>s.name===match[2]);if(after? !actual||normalized(actual.sql)!==normalized(sql):Boolean(actual))throw new Error('0009 schema/history disagreement');}
 return {after,pending:after?[]:[migration9],journalReady:!!table,mirrorReady:!!trigger,history};
}
export async function writeExternalPack(folder:string,files:Migration[]){await mkdir(resolve(folder,'migrations'),{recursive:true});await copyFile(files[8]!.path,resolve(folder,'migrations',migration9));if(sha(await readFile(resolve(folder,'migrations',migration9)))!==files[8]!.bytesHash)throw new Error('Migration copy changed');
 const config={name:'ouahad-external-migration-tool',account_id:'d3403626f6382d917bac34c5281ce279',compatibility_date:'2026-11-17',d1_databases:[{binding:'MIGRATION_DB',database_name:productionName,database_id:productionD1,migrations_dir:'migrations',migrations_table:externalJournal}]};
 await writeFile(resolve(folder,'wrangler.json'),JSON.stringify(config,null,2));await writeFile(resolve(folder,'journal.sql'),externalJournalSql+';');await writeFile(resolve(folder,'mirror.sql'),externalMirrorSql(files[8]!.checksum)+';');await writeFile(resolve(folder,'manifest.json'),JSON.stringify({databaseId:productionD1,files,onlyPending:migration9},null,2));return resolve(folder,'wrangler.json');
}
