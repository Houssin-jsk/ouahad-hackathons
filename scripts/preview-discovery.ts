import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {openLocalD1,migrate} from '../src/local-d1.ts';
import {dailySources} from '../src/sources-automatic.ts';
import {discoverySources} from '../src/discovery-config.ts';
import {runDailySync} from '../src/sync.ts';
import {listenCatalog} from '../src/web/server.ts';
import type {DiscoveryDeskConfig} from '../src/discovery/config.ts';

const live=process.argv.includes('--live');
if(process.argv.slice(2).some(arg=>!['--live','--replay'].includes(arg)))throw new Error('Use --replay (default) or --live');
const runtime=await openLocalD1(resolve(live?'.local/discovery-desk-live':'.local/discovery-desk-replay'));
await migrate(runtime.db);
const replaySources=async()=>{
 const [rss,api]=await Promise.all([readFile('test/fixtures/uca-rss.xml','utf8'),readFile('test/fixtures/hack-club.json','utf8')]);
 // Real Phase 1 recordings. Omit the manual reference overlay to exercise unverified intake.
 return dailySources([],async request=>new Response(String(request).includes('hackclub.com')?api:rss),
  ()=>new Date('2026-11-17T14:35:07.972Z'),undefined,discoverySources.filter(source=>['uca-rss','hack-club'].includes(source.id)));
};
const desk:DiscoveryDeskConfig={owners:['dev-aya'],manualRuns:true,...(!live?{replay:true,sources:replaySources}:{})};
if(!live)await runDailySync(runtime.db,{reviews:[],sources:await replaySources(),runId:'recorded-intake-2026-11-17',trigger:'manual'});
process.env.NODE_ENV='development';
const app=await listenCatalog(runtime.db,{port:4194,authEnvironment:{AUTH_MODE:'demo'},discovery:desk});
console.log('Discovery Desk: '+app.url+'/admin/discovery');
console.log('Sign in as Aya (local owner); Sami is not an owner. Public catalog starts empty.');
console.log(live?'LIVE checks are available through the owner Run discovery button. Local D1 only.':'RECORDED replay: captured UCA/Hack Club responses, no live feed requests. The other four sources remain unchecked.');
process.on('SIGINT',async()=>{await app.close();await runtime.close();process.exit();});
