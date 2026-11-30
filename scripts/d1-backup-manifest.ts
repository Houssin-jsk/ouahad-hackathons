// Owner CLI: read-only D1 row hashes and backup comparison. Never creates/restores a
// database or prints records, sessions, codes, delivery addresses or encrypted payloads.
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,relative,isAbsolute,sep} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {openRemoteD1} from '../src/remote-d1.ts';
import {applicationSnapshot} from './migration-fixture.ts';
import {productionD1} from '../src/migrations/wrangler-release.ts';

const [action,first,second,...extra]=process.argv.slice(2);if(extra.length||!first||!second||!['capture','compare'].includes(action??''))throw new Error('Usage: node scripts/d1-backup-manifest.ts capture <explicit D1 UUID> <absolute private manifest path> | compare <manifest A> <manifest B>');
if(action==='compare'){
 const a=JSON.parse(await readFile(first,'utf8')),b=JSON.parse(await readFile(second,'utf8'));
 if(a.snapshot.foreignKeyViolations||b.snapshot.foreignKeyViolations||!isDeepStrictEqual(a.snapshot.tables,b.snapshot.tables)||!isDeepStrictEqual(a.snapshot.schema.map((s:{name:string;type:string})=>[s.name,s.type]),b.snapshot.schema.map((s:{name:string;type:string})=>[s.name,s.type])))throw new Error('Backup manifests differ. Stop; inspect privately. No database was changed.');
 console.log('Verified matching schema objects, every table’s row digest/count, and zero foreign-key violations.');
}else{
 if(!isAbsolute(second))throw new Error('An absolute owner-private output path is required.');const path=resolve(second),fromWorkspace=relative(resolve('.'),path);
 if(first.toLowerCase()===productionD1&&(!(isAbsolute(fromWorkspace)||fromWorkspace==='..'||fromWorkspace.startsWith('..'+sep))||/[\\/]onedrive(?:[\\/]|\s*-)/i.test(path)))throw new Error('Production manifests must stay outside this workspace and OneDrive. Use an owner-private encrypted backup directory.');
 const db=await openRemoteD1(first);try{
  const snapshot=await applicationSnapshot(db.db);if(snapshot.foreignKeyViolations)throw new Error('Foreign-key violations; backup verification refused.');
  await writeFile(path,JSON.stringify({databaseId:first,capturedAt:new Date().toISOString(),snapshot},null,2),{flag:'wx',mode:0o600});
  console.log('Private hash manifest written. No row values were included.');
 }finally{await db.close();}
}
