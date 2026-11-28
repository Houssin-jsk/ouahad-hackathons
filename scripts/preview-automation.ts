import {openLocalD1,migrate} from '../src/local-d1.ts';
import {listenCatalog} from '../src/web/server.ts';
import {readFile} from 'node:fs/promises';
import {loadReferenceCandidates} from '../src/automation/reference.ts';
const r=await openLocalD1('.local/d1-automation');await migrate(r.db);await loadReferenceCandidates(r.db,JSON.parse(await readFile('data/automation-reference.json','utf8')));process.env.NODE_ENV='development';
const app=await listenCatalog(r.db,{port:4199,authEnvironment:{AUTH_MODE:'demo'},discovery:{owners:['dev-aya'],automation:{publicationAvailable:false,notificationLiveAvailable:false,localCapture:true}}});
console.log('Local automation Desk: '+app.url+'/admin/discovery/automation (Aya owner). Publication deployment switch OFF; AI OFF; live email OFF.');
async function close(){await app.close();await r.close();process.exit();}process.on('SIGINT',close);process.on('SIGTERM',close);
