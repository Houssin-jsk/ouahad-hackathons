// Local end-to-end live demonstration. Key stays in memory/child environment.
import {resolve,relative,isAbsolute} from 'node:path';
import {mkdir} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {openLocalD1,migrate} from '../src/local-d1.ts';
import {listenCatalog} from '../src/web/server.ts';
import {phase1Sources} from '../src/phase1-seed.ts';
import {importIntoD1} from '../src/catalog-write.ts';
const args=process.argv.slice(2);if(args.length&&!(args.length===2&&args[0]==='--sources'))throw new Error('Usage: node scripts/preview-external-discovery.ts [--sources id,id]');
const store=resolve('.local/d1-external-preview'),rel=relative(resolve('.local'),store);if(!rel||rel.startsWith('..')||isAbsolute(rel))throw new Error('Local store required');
const runtime=await openLocalD1(store);await migrate(runtime.db);await importIntoD1(runtime.db,await phase1Sources(),{seedOnly:true});process.env.NODE_ENV='development';
const secret=randomBytes(32).toString('hex'),app=await listenCatalog(runtime.db,{port:4198,authEnvironment:{AUTH_MODE:'demo',DISCOVERY_INTAKE_ENABLED:'true',DISCOVERY_INTAKE_SECRET:secret},discovery:{owners:['dev-aya']}});
let closing=false;async function close(){if(closing)return;closing=true;await app.close();await runtime.close();process.exit();}process.on('SIGINT',close);process.on('SIGTERM',close);
await mkdir('.local/external-discovery',{recursive:true});const file=resolve('.local/external-discovery/live-'+randomUUID()+'.json'),cli=promisify(execFile),env={PATH:process.env.PATH,SYSTEMROOT:process.env.SYSTEMROOT,LOCALAPPDATA:process.env.LOCALAPPDATA,TEMP:process.env.TEMP,DISCOVERY_INTAKE_URL:app.url+'/api/discovery/intake',DISCOVERY_INTAKE_SECRET:secret};
console.log('Local external discovery Desk: '+app.url+'/admin/discovery (Aya owner; Sami denied). No production resources or emails.');
try{const collected=JSON.parse((await cli(process.execPath,['src/discovery-collector-cli.ts','collect','--output',file,...(args.length?args:[])],{env,windowsHide:true,maxBuffer:1024*1024})).stdout);console.log(JSON.stringify(collected));for(let n=0;n<2;n++)console.log(JSON.parse((await cli(process.execPath,['src/discovery-collector-cli.ts','send','--file',file],{env,windowsHide:true})).stdout));}catch{console.error('Local collection or delivery incomplete; public bundle retained if created. No credential or payload details logged.');}
