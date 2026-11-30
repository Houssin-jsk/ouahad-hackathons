// Read-only production preflight plus local pack. Does not initialize any remote table.
import {mkdir,mkdtemp,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {openRemoteD1} from '../src/remote-d1.ts';
import {externalReleaseFiles,inspectExternalRelease,writeExternalPack} from '../src/migrations/external-release.ts';
import {productionD1,wranglerVersion} from '../src/migrations/wrangler-release.ts';
const account='d3403626f6382d917bac34c5281ce279';if(process.argv.slice(2).join(' ')!==`--database ${productionD1} --account ${account}`)throw new Error('Explicit production database/account arguments required');
if(process.env.CLOUDFLARE_ACCOUNT_ID&&process.env.CLOUDFLARE_ACCOUNT_ID!==account)throw new Error('Account override mismatch');process.env.CLOUDFLARE_ACCOUNT_ID=account;
const execute=promisify(execFile),wrangler=resolve('node_modules/wrangler/bin/wrangler.js');
if((await execute(process.execPath,[wrangler,'--version'])).stdout.trim()!==wranglerVersion)throw new Error('Unvalidated Wrangler version');
const auth=JSON.parse((await execute(process.execPath,[wrangler,'whoami','--json'])).stdout);if(!auth.loggedIn||!auth.accounts?.some((a:{id:string})=>a.id===account)||!auth.tokenPermissions?.includes('d1:write'))throw new Error('Wrangler authorization mismatch');
const r=await openRemoteD1(productionD1);try{const files=await externalReleaseFiles(),state=await inspectExternalRelease(r.db,files);await mkdir('.local/external-release',{recursive:true});const folder=await mkdtemp(resolve('.local/external-release/pack-')),config=await writeExternalPack(folder,files);console.log(JSON.stringify({readOnly:true,databaseId:productionD1,account,folder,config,hash:files[8]!.bytesHash,...state}));}finally{await r.close();}
