// Local recorded-public candidates and catalog drafts only; never a production copy.
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {openLocalD1,migrate} from '../src/local-d1.ts';
import {manualSource} from '../src/sources.ts';
import {importIntoD1} from '../src/catalog-write.ts';
import {loadReferenceCandidates} from '../src/automation/reference.ts';
export async function verificationPreviewDatabase(){
 const r=await openLocalD1(resolve('.local/d1-verification'));try{
  await migrate(r.db);await r.db.prepare("INSERT OR IGNORE INTO private_users VALUES('dev-aya','Aya','demo'),('dev-sami','Sami','demo')").run();
  await importIntoD1(r.db,[manualSource('data/references.json')]);
  await loadReferenceCandidates(r.db,JSON.parse(await readFile('data/automation-reference.json','utf8')));
  return r;
 }catch(error){await r.close();throw error;}
}
