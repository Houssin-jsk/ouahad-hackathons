// Synthetic private rows plus recorded public Phase 1 records. Never a production export.
import {openLocalD1,type Database} from '../src/local-d1.ts';
import {importIntoD1} from '../src/catalog-write.ts';
import {phase1Sources} from '../src/phase1-seed.ts';
import {addExternal,privateEntries,updateProgress,saveCatalog} from '../src/private/entries.ts';
import {getEmailSettings,reconcileUserReminders} from '../src/private/reminders.ts';
import {readFile} from 'node:fs/promises';
import {literal,releaseMigrations,sha} from '../src/migrations/wrangler-release.ts';
import {DatabaseSync} from 'node:sqlite';

export async function fixtureDatabase(){
 const runtime=await openLocalD1(false),db=runtime.db,files=await releaseMigrations({historicalPack:true}),now=new Date('2026-11-21T12:00:00Z');
 try{
  await db.prepare('CREATE TABLE catalog_migrations(name TEXT PRIMARY KEY NOT NULL,checksum TEXT NOT NULL)').run();
  for(const file of files.slice(0,7)){const text=await readFile(file.path,'utf8');await db.batch([...text.split(/^-- statement-break\s*$/m).map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)),db.prepare('INSERT INTO catalog_migrations VALUES(?,?)').bind(file.name,file.checksum)]);}
  const imported=await importIntoD1(db,await phase1Sources(),{now});if(imported.totals?.editions!==10)throw new Error('Fixture must contain ten recorded public editions.');
  const editions=(await db.prepare('SELECT id,pending_revision_id FROM editions ORDER BY id LIMIT 2').all<{id:string;pending_revision_id:string}>()).results;
  for(const e of editions)await db.batch([
   db.prepare("UPDATE edition_revisions SET review_state='approved',decided_at=? WHERE id=?").bind(now.toISOString(),e.pending_revision_id),
   db.prepare("INSERT INTO owner_actions(edition_id,revision_id,action,occurred_at,note) VALUES (?,?,'publish',?,'Synthetic upgrade approval')").bind(e.id,e.pending_revision_id,now.toISOString()),
   db.prepare("UPDATE editions SET publication_state='published',approved_revision_id=pending_revision_id,pending_revision_id=NULL WHERE id=?").bind(e.id),
  ]);
  for(const user of ['usr_migration_owner','usr_migration_other']){
   await db.prepare("INSERT INTO private_users VALUES (?,?,'provider')").bind(user,'Synthetic migration identity').run();
   await db.prepare('INSERT INTO provider_identities VALUES (?,?,?,?)').bind('https://accounts.google.com','synthetic-subject-'+user,user,now.toISOString()).run();
   const id=await addExternal(db,user,{title:'Synthetic private migration fixture',domain:'Data',eventUrl:null,stage:{name:'Final',eventStart:'2026-12-20',eventEnd:null,timeZone:'Africa/Casablanca',format:'online',entry:'direct',requiresStage:null,fixedAttendance:true}},now);
   const stage=(await privateEntries(db,user,now,id))[0]!.stages[0]!.key;await updateProgress(db,user,id,stage,'decision','accepted',now);await getEmailSettings(db,user,now);await reconcileUserReminders(db,user,now,false);
  }
  await saveCatalog(db,'usr_migration_owner',editions[0]!.id,now);
  await db.prepare('INSERT INTO private_sessions VALUES(?,?,?,?,?)').bind('a'.repeat(64),'usr_migration_owner','b'.repeat(64),'2026-11-22T00:00:00Z','synthetic-fixture-only').run();
  await db.prepare(`INSERT INTO email_deliveries(id,kind,user_id,encrypted_payload,state,next_attempt_at,expires_at,created_at,updated_at)
   VALUES ('synthetic-queued-delivery','reminder','usr_migration_owner','synthetic-not-a-real-encrypted-message','queued',?,?,?,?)`).bind(now.toISOString(),'2026-12-20T00:00:00Z',now.toISOString(),now.toISOString()).run();
  await db.prepare("INSERT INTO email_budget_reservations VALUES('synthetic-queued-delivery','synthetic-budget','reminders')").run();
  return runtime;
 }catch(error){await runtime.close();throw error;}
}
export async function applicationSnapshot(db:Database,reference?:{tables:Record<string,{columns:string[]}>}){
 const schema=(await db.prepare("SELECT name,type,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT GLOB '_cf_*' AND sql IS NOT NULL ORDER BY type,name").all<{name:string;type:string;sql:string}>()).results;
 const tables:Record<string,{columns:string[];count:number;digest:string}>={};
 const selected=schema.filter(s=>s.type==='table'&&(!reference||reference.tables[s.name]));
 const results=await db.batch([...selected.flatMap(table=>[db.prepare('PRAGMA table_info("'+table.name+'")'),db.prepare('SELECT '+(reference?reference.tables[table.name]!.columns.map(c=>'"'+c+'"').join(','):'*')+' FROM "'+table.name+'"')]),db.prepare('PRAGMA foreign_key_check')]);
 for(const [index,table]of selected.entries()){
  const columns=reference?reference.tables[table.name]!.columns:(results[index*2]!.results as {name:string}[]).map(c=>c.name).sort();
  const rows=results[index*2+1]!.results as Record<string,unknown>[];
  tables[table.name]={columns,count:rows.length,digest:sha(JSON.stringify(rows.map(r=>JSON.stringify(columns.map(c=>r[c]))).sort()))};
 }
 const fk=results.at(-1)!.results;
 return {schema,tables,foreignKeyViolations:fk.length};
}
export async function syntheticFixtureSql(db:Database){
 const snapshot=await applicationSnapshot(db),tableDefs=snapshot.schema.filter(s=>s.type==='table'),pending=new Map(tableDefs.map(s=>[s.name,s]));
 const ordered:typeof tableDefs=[];
 while(pending.size){let progressed=false;for(const [name,table]of pending){const parents=(await db.prepare('PRAGMA foreign_key_list("'+name+'")').all<{table:string;from:string}>()).results.filter(f=>!(name==='editions'&&f.table==='edition_revisions')).map(f=>f.table);if(parents.every(parent=>parent===name||!pending.has(parent))){ordered.push(table);pending.delete(name);progressed=true;}}if(!progressed)throw new Error('Unexpected cyclic fixture schema.');}
 const sql=tableDefs.map(t=>t.sql+';'),heads:string[]=[];
 for(const table of ordered){const rows=(await db.prepare('SELECT * FROM "'+table.name+'"').all<Record<string,unknown>>()).results;for(const row of rows){const copy={...row};if(table.name==='editions'){heads.push(`UPDATE editions SET approved_revision_id=${literal(row.approved_revision_id)},pending_revision_id=${literal(row.pending_revision_id)},publication_state=${literal(row.publication_state)} WHERE id=${literal(row.id)};`);copy.approved_revision_id=null;copy.pending_revision_id=null;if(copy.publication_state==='published')copy.publication_state='draft';}sql.push(`INSERT INTO "${table.name}" (${Object.keys(copy).map(c=>'"'+c+'"').join(',')}) VALUES (${Object.values(copy).map(literal).join(',')});`);}}
 sql.push(...heads,...snapshot.schema.filter(s=>s.type!=='table').map(s=>s.sql+';'));
 return sql.join('\n');
}

// Reference hashes for resuming the disposable rehearsal; this reads only our saved
// synthetic fixture, never a production backup or a live account/session database.
export function fixtureSnapshotFromSql(sql:string){
 const db=new DatabaseSync(':memory:');try{
  db.exec('PRAGMA foreign_keys=ON;'+sql);
  const schema=db.prepare("SELECT name,type,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT GLOB '_cf_*' AND sql IS NOT NULL ORDER BY type,name").all().map(r=>({name:String(r.name),type:String(r.type),sql:String(r.sql)}));
  const tables:Record<string,{columns:string[];count:number;digest:string}>={};
  for(const table of schema.filter(s=>s.type==='table')){const columns=db.prepare('PRAGMA table_info("'+table.name+'")').all().map(r=>String(r.name)).sort(),rows=db.prepare('SELECT * FROM "'+table.name+'"').all();tables[table.name]={columns,count:rows.length,digest:sha(JSON.stringify(rows.map(r=>JSON.stringify(columns.map(c=>r[c]))).sort()))};}
  return {schema,tables,foreignKeyViolations:db.prepare('PRAGMA foreign_key_check').all().length};
 }finally{db.close();}
}
