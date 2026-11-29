import {verificationPreviewDatabase} from './verification-fixture.ts';
import {listenCatalog} from '../src/web/server.ts';
const args=process.argv.slice(2);if(args.length&&!(args.length===2&&args[0]==='--port'&&/^\d+$/.test(args[1]!)))throw Error('Use --port 4198');
const secret=process.env.VERIFICATION_RUNNER_SECRET;if(!/^[a-f0-9]{64}$/.test(secret??''))throw Error('Set an ephemeral development VERIFICATION_RUNNER_SECRET in this shell; never paste or log it');
process.env.NODE_ENV='development';const r=await verificationPreviewDatabase(),app=await listenCatalog(r.db,{port:Number(args[1]??4198),authEnvironment:{AUTH_MODE:'demo',VERIFICATION_RUNNER_ENABLED:'true',VERIFICATION_RUNNER_SECRET:secret},discovery:{owners:['dev-aya'],verification:true,automation:{publicationAvailable:false,notificationLiveAvailable:false,localCapture:true}}});
console.log('Local verification preview: '+app.url+'/admin/discovery/inbox — Aya is the local owner. No production bindings or live email.');
const stop=async()=>{await app.close();await r.close();};process.once('SIGINT',()=>void stop());process.once('SIGTERM',()=>void stop());
