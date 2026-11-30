// Read-only remote preflight + local release files. Never initializes a remote journal,
// runs migrations, exports data or deploys a Worker.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createRequire} from 'node:module';
import {dirname,resolve} from 'node:path';
import {readFile,mkdir,mkdtemp} from 'node:fs/promises';
import {openRemoteD1} from '../src/remote-d1.ts';
import {releaseMigrations,inspectRelease,writeReleasePack,productionD1,productionName,wranglerVersion} from '../src/migrations/wrangler-release.ts';

const args=process.argv.slice(2);
if(args.length!==4||args[0]!=='--database'||args[2]!=='--account')throw new Error('Usage: node scripts/prepare-d1-release.ts --database <explicit UUID> --account <explicit account ID>');
const id=args[1]!,accountId=args[3]!;if(!/^[a-f0-9-]{36}$/.test(id)||!/^[a-f0-9]{32}$/.test(accountId))throw new Error('Invalid explicit target identifiers.');
if(process.env.CLOUDFLARE_ACCOUNT_ID&&process.env.CLOUDFLARE_ACCOUNT_ID!==accountId)throw new Error('Shell account override disagrees with requested account.');
const require=createRequire(import.meta.url),pkg=require.resolve('cf/package.json'),meta=JSON.parse(await readFile(pkg,'utf8')),bin=resolve(dirname(pkg),meta.bin.cf),execute=promisify(execFile);
const env={...process.env,CLOUDFLARE_ACCOUNT_ID:accountId};
const who=JSON.parse((await execute(process.execPath,[bin,'auth','whoami'],{env,windowsHide:true})).stdout);
if(!who.authenticated||!who.accounts?.some((a:{id:string})=>a.id===accountId))throw new Error('Authenticated account does not match the explicit target.');
const wrangler=resolve('node_modules/wrangler/bin/wrangler.js');
if((await execute(process.execPath,[wrangler,'--version'],{env,windowsHide:true})).stdout.trim()!==wranglerVersion)throw new Error('Wrangler version differs from the verified release transport.');
const wranglerAuth=JSON.parse((await execute(process.execPath,[wrangler,'whoami','--json'],{env,windowsHide:true})).stdout);
if(!wranglerAuth.loggedIn||!wranglerAuth.accounts?.some((a:{id:string})=>a.id===accountId)||!wranglerAuth.tokenPermissions?.includes('d1:write'))throw new Error('Wrangler account/D1 authorization does not match the verified transport.');
const target=JSON.parse((await execute(process.execPath,[bin,'d1','get',id],{env,windowsHide:true})).stdout);
if(target.uuid!==id||id===productionD1&&target.name!==productionName||id!==productionD1&&!/^ouahad-discovery-rehearsal-/.test(target.name))throw new Error('Database identity does not match an approved production or disposable rehearsal target.');
// The existing adapter uses this same account override only in this child process.
process.env.CLOUDFLARE_ACCOUNT_ID=accountId;
const runtime=await openRemoteD1(id);try{
 const files=await releaseMigrations(),state=await inspectRelease(runtime.db,files);
 const parent=resolve('.local/d1-release');await mkdir(parent,{recursive:true});const folder=await mkdtemp(resolve(parent,'pack-'));
 const config=await writeReleasePack(folder,{id,name:target.name,accountId},files);
 console.log(JSON.stringify({readOnly:true,databaseId:id,databaseName:target.name,accountId,wranglerVersion,pending:state.pending,journalReady:state.journalReady,mirrorReady:state.mirrorReady,config,folder,migrationBytesHash:files[7]!.bytesHash},null,2));
}finally{await runtime.close();}
