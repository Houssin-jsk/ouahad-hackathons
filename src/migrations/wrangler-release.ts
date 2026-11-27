import {createHash} from 'node:crypto';
import {copyFile,mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import type {Database} from '../local-d1.ts';
import {unstable_splitSqlQuery} from 'wrangler';
import {DatabaseSync} from 'node:sqlite';

export const productionD1='eee8ef16-7e86-474a-bc4f-c6a9c95c8989';
export const productionName='ouahad-hackathons-production';
export const journal='discovery_wrangler_migrations';
export const mirror='discovery_wrangler_checksum';
export const migration8='0008_discovery_desk.sql';
export const wranglerVersion='4.165.0';
export function assertDisposableIdentity(id:string,name:string){
 if(id===productionD1||name===productionName||!/^ouahad-discovery-rehearsal-[a-f0-9]{8}-(stage|restore)$/.test(name)||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id))throw new Error('Refused: not an explicitly identified disposable rehearsal database.');
}
export const migrationNames=['0001_catalog.sql','0002_sync.sql','0003_private.sql','0004_provider_auth.sql','0005_local_email_codes.sql','0006_stage_reminders.sql','0007_transactional_email.sql',migration8] as const;
export function prepareRestoreSql(raw:string){
 const groups:{tables:string[];indexes:string[];views:string[];data:string[];triggers:string[]}={tables:[],indexes:[],views:[],data:[],triggers:[]};
 for(const statement of unstable_splitSqlQuery(raw)){
  const sql=statement.trim();if(!sql)continue;
  if(/^PRAGMA\s+defer_foreign_keys\s*=\s*(TRUE|ON|1)\s*;?$/i.test(sql))continue;
  if(/^CREATE\s+TABLE\b/i.test(sql))groups.tables.push(sql);
  else if(/^CREATE\s+(UNIQUE\s+)?INDEX\b/i.test(sql))groups.indexes.push(sql);
  else if(/^CREATE\s+VIEW\b/i.test(sql))groups.views.push(sql);
  else if(/^CREATE\s+TRIGGER\b/i.test(sql))groups.triggers.push(sql);
  else if(/^INSERT\s+INTO\b/i.test(sql)||/^DELETE\s+FROM\s+["`]?sqlite_sequence["`]?\s*;?$/i.test(sql))groups.data.push(sql);
  else throw new Error('Unsupported statement in D1 export; restore preparation refused.');
 }
 if(!groups.tables.length)throw new Error('Export has no table definitions.');
 // Read the export in an isolated in-memory SQLite database, with no remote connection.
 // D1's file importer does not make forward/cyclic row deferral sufficient for this
 // schema. Validate all FKs offline, then emit parents first and attach edition heads
 // only after their revisions exist. Values and final publication states are preserved.
 const db=new DatabaseSync(':memory:',{enableForeignKeyConstraints:false});
 try{
  db.exec([...groups.tables,...groups.indexes,...groups.views,...groups.data,...groups.triggers].map(s=>s.replace(/;\s*$/,'')+';').join('\n'));
  if(db.prepare('PRAGMA foreign_key_check').all().length)throw new Error('Backup contains invalid foreign keys; restore refused.');
  const defs=db.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
  const pending=new Map(defs.map(r=>[String(r.name),String(r.sql)])),ordered:{name:string;sql:string}[]=[];
  while(pending.size){let progress=false;for(const [name,sql]of pending){
   const parents=db.prepare('PRAGMA foreign_key_list("'+name.replace(/"/g,'""')+'")').all().filter(f=>!(name==='editions'&&f.table==='edition_revisions')).map(f=>String(f.table));
   if(parents.every(p=>p===name||!pending.has(p))){ordered.push({name,sql});pending.delete(name);progress=true;}
  }if(!progress)throw new Error('Unsupported cyclic backup schema; restore refused.');}
  const rows:string[]=[],heads:string[]=[];
  for(const table of ordered){const query=db.prepare('SELECT * FROM "'+table.name.replace(/"/g,'""')+'"');query.setReadBigInts(true);
   let records=query.all();
   if(table.name==='stages'){
    const backlog=[...records],sorted:typeof records=[],seen=new Set<string>();
    while(backlog.length){let progress=false;for(let n=backlog.length-1;n>=0;n--){const row=backlog[n]!;if(row.requires_stage_key===null||seen.has(JSON.stringify([row.revision_id,row.requires_stage_key]))){sorted.push(row);seen.add(JSON.stringify([row.revision_id,row.stage_key]));backlog.splice(n,1);progress=true;}}if(!progress)throw new Error('Cyclic stage prerequisites; restore refused.');}
    records=sorted;
   }
   for(const row of records){
    const copy={...row};if(table.name==='editions'){
     heads.push(`UPDATE editions SET approved_revision_id=${literal(row.approved_revision_id)},pending_revision_id=${literal(row.pending_revision_id)},publication_state=${literal(row.publication_state)} WHERE id=${literal(row.id)}`);
     copy.approved_revision_id=null;copy.pending_revision_id=null;if(copy.publication_state==='published')copy.publication_state='draft';
    }
    rows.push(`INSERT INTO "${table.name.replace(/"/g,'""')}" (${Object.keys(copy).map(c=>'"'+c.replace(/"/g,'""')+'"').join(',')}) VALUES (${Object.values(copy).map(literal).join(',')})`);
   }
  }
  const sequence:string[]=[];
  if(db.prepare("SELECT name FROM sqlite_master WHERE name='sqlite_sequence'").get()){
   const query=db.prepare('SELECT name,seq FROM sqlite_sequence');query.setReadBigInts(true);for(const row of query.all())sequence.push(`DELETE FROM sqlite_sequence WHERE name=${literal(row.name)}`,`INSERT INTO sqlite_sequence(name,seq) VALUES(${literal(row.name)},${literal(row.seq)})`);
  }
  return [...ordered.map(t=>t.sql),...groups.indexes,...groups.views,...rows,...heads,...sequence,...groups.triggers].map(s=>s.replace(/;\s*$/,'')+';').join('\n');
 }finally{db.close();}
}
export type Migration={name:string;checksum:string;bytesHash:string;path:string};
export const sha=(text:string|Uint8Array)=>createHash('sha256').update(text).digest('hex');
export const literal=(value:unknown):string=>value===null?'NULL':typeof value==='number'||typeof value==='bigint'?String(value):value instanceof Uint8Array?"X'"+Buffer.from(value).toString('hex')+"'":String(value).includes('\0')?"CAST(X'"+Buffer.from(String(value)).toString('hex')+"' AS TEXT)":"'"+String(value).replace(/'/g,"''")+"'";
export async function releaseMigrations({historicalPack=false}={}){
 const folder=new URL('../../migrations/',import.meta.url);
 const all=(await readdir(folder)).filter(n=>/^\d+_.+\.sql$/.test(n)).sort();
 // Fixture-only access to the frozen 0008 pack. Remote release tools keep the
 // default fail-closed guard when a newer, separately unapproved migration exists.
 const names=historicalPack?all.filter(n=>(migrationNames as readonly string[]).includes(n)):all;
 if(JSON.stringify(names)!==JSON.stringify(migrationNames))throw new Error('Release supports exactly migrations 0001–0008; review any additional migration first.');
 return Promise.all(names.map(async name=>{const bytes=await readFile(new URL(name,folder));return {name,checksum:sha(bytes.toString('utf8').replace(/\r\n/g,'\n')),bytesHash:sha(bytes),path:fileURLToPath(new URL(name,folder))};}));
}
export function checkHistory(rows:{name:string;checksum:string}[],files:Migration[]){
 const expected=files.slice(0,rows.length);
 if(![7,8].includes(rows.length)||JSON.stringify(rows.map(r=>r.name))!==JSON.stringify(expected.map(f=>f.name))||rows.some((r,n)=>r.checksum!==expected[n]?.checksum))throw new Error('Migration history is missing, unexpected or checksum-mismatched.');
 return rows.length===7?'before':'after';
}
export const journalSql=`CREATE TABLE ${journal} (id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT UNIQUE,applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)`;
export function mirrorSql(checksum:string){
 if(!/^[a-f0-9]{64}$/.test(checksum))throw new Error('Invalid checksum');
 return `CREATE TRIGGER ${mirror} AFTER INSERT ON ${journal} BEGIN
 SELECT CASE WHEN NEW.name <> '${migration8}' THEN RAISE(ABORT,'Only migration 0008 is approved for this transport') END;
 INSERT INTO catalog_migrations(name,checksum) VALUES(NEW.name,'${checksum}');
 END`;
}
// Read-only. In particular, do not run Wrangler migrations list on an unprepared production
// DB: Wrangler initializes its tracking table even when the requested action sounds read-only.
export async function inspectRelease(db:Database,files:Migration[]){
 const history=(await db.prepare('SELECT name,checksum FROM catalog_migrations ORDER BY name').all<{name:string;checksum:string}>()).results;
 const state=checkHistory(history,files);
 const schema=(await db.prepare("SELECT name,type,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT GLOB '_cf_*' ORDER BY name").all<{name:string;type:string;sql:string}>()).results;
 const fk=(await db.prepare('PRAGMA foreign_key_check').all()).results;
 if(fk.length)throw new Error('Foreign-key violations; release refused.');
 const names=new Set(schema.map(s=>s.name));
 if(state==='before'&&names.has('discovery_evidence'))throw new Error('0008 schema exists without its checksum record; investigate partial state.');
 if(state==='after'&&!names.has('discovery_evidence'))throw new Error('0008 history exists without its schema.');
 const tracked=names.has(journal)?(await db.prepare(`SELECT name FROM ${journal} ORDER BY id`).all<{name:string}>()).results:[];
 if(tracked.some(r=>r.name!==migration8)||state==='before'&&tracked.length||state==='after'&&tracked.length!==1)throw new Error('Wrangler journal and canonical history disagree; release refused.');
 const normalize=(s:string)=>s.replace(/\s+/g,' ').trim().replace(/;$/,'');
 const table=schema.find(s=>s.name===journal),trigger=schema.find(s=>s.name===mirror);
 if(table&&(table.type!=='table'||normalize(table.sql)!==normalize(journalSql)))throw new Error('Unexpected Wrangler journal definition.');
 if(trigger&&(trigger.type!=='trigger'||normalize(trigger.sql)!==normalize(mirrorSql(files[7]!.checksum))))throw new Error('Unexpected checksum mirror definition.');
 if(state==='after'&&!trigger)throw new Error('Missing checksum mirror.');
 return {state,pending:state==='before'?[migration8]:[],journalReady:Boolean(table),mirrorReady:Boolean(trigger),history,schema};
}
export async function writeReleasePack(folder:string,target:{id:string;name:string;accountId:string},files:Migration[]){
 if(!/^[a-f0-9-]{36}$/.test(target.id)||!/^[a-f0-9]{32}$/.test(target.accountId)||!/^[-a-z0-9]+$/.test(target.name))throw new Error('Explicit valid database identity and account are required.');
 if(target.id===productionD1&&target.name!==productionName||target.id!==productionD1&&target.name===productionName)throw new Error('Production name/UUID mismatch.');
 const root=resolve(folder);await mkdir(resolve(root,'migrations'),{recursive:true});
 // A release pack contains only an unchanged copy of 0008. Earlier application history is
 // preserved in catalog_migrations; the standard Wrangler journal tracks only this transport.
 await copyFile(files[7]!.path,resolve(root,'migrations',migration8));
 const config={name:'ouahad-d1-migration-tool',account_id:target.accountId,compatibility_date:'2026-11-17',d1_databases:[{binding:'MIGRATION_DB',database_name:target.name,database_id:target.id,migrations_dir:'migrations',migrations_table:journal}]};
 await writeFile(resolve(root,'wrangler.json'),JSON.stringify(config,null,2));
 await writeFile(resolve(root,'journal.sql'),journalSql+';');await writeFile(resolve(root,'mirror.sql'),mirrorSql(files[7]!.checksum)+';');
 await writeFile(resolve(root,'manifest.json'),JSON.stringify({target,wranglerVersion,files,onlyPending:migration8},null,2));
 if(sha(await readFile(resolve(root,'migrations',migration8)))!==files[7]!.bytesHash)throw new Error('Release copy differs from original 0008.');
 return resolve(root,'wrangler.json');
}
