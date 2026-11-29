// Read-only production inspection. Journal setup and Wrangler apply are separate.
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {openRemoteD1} from '../src/remote-d1.ts';
import {verificationReleaseFiles,inspectVerificationRelease,writeVerificationPack} from '../src/migrations/verification-release.ts';
import {productionD1,wranglerVersion} from '../src/migrations/wrangler-release.ts';
const account='d3403626f6382d917bac34c5281ce279';
if(process.argv.slice(2).join(' ')!==`--database ${productionD1} --account ${account}`||process.env.CLOUDFLARE_ACCOUNT_ID&&process.env.CLOUDFLARE_ACCOUNT_ID!==account)throw Error('Explicit production identity required');
process.env.CLOUDFLARE_ACCOUNT_ID=account;
const execute=promisify(execFile),cli=resolve('node_modules/wrangler/bin/wrangler.js');
if((await execute(process.execPath,[cli,'--version'])).stdout.trim()!==wranglerVersion)throw Error('Unvalidated Wrangler version');
const auth=JSON.parse((await execute(process.execPath,[cli,'whoami','--json'])).stdout);if(!auth.loggedIn||!auth.accounts?.some((a:{id:string})=>a.id===account)||!auth.tokenPermissions?.includes('d1:write'))throw Error('Wrong account/authorization');
const r=await openRemoteD1(productionD1);try{
 const files=await verificationReleaseFiles(),state=await inspectVerificationRelease(r.db,files);await mkdir('.local/verification-release',{recursive:true});const folder=await mkdtemp(resolve('.local/verification-release/pack-')),config=await writeVerificationPack(folder,files);
 const manifest={readOnly:true,databaseId:productionD1,account,folder,config,hash:files[10]!.bytesHash,...state};await writeFile(resolve(folder,'manifest.json'),JSON.stringify(manifest,null,2));console.log(JSON.stringify(manifest));
}finally{await r.close();}
