// Does not connect to D1. Preserve the raw export and create a separate restore copy.
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {prepareRestoreSql,sha} from '../src/migrations/wrangler-release.ts';
const [source,destination,...extra]=process.argv.slice(2);if(!source||!destination||extra.length||resolve(source)===resolve(destination))throw new Error('Usage: node scripts/prepare-d1-restore.ts <raw-export.sql> <new-restore.sql>');
const raw=await readFile(source,'utf8'),ready=prepareRestoreSql(raw);await writeFile(destination,ready,{flag:'wx',mode:0o600});
console.log(JSON.stringify({rawSha256:sha(raw),restoreSha256:sha(ready),rawUnchanged:true}));
