import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {collectionReport} from '../src/discovery/collection-report.ts';
const args=process.argv.slice(2);if(args.some(x=>x!=='--allow-partial'))throw Error('Unsupported report option');
const report=collectionReport(JSON.parse(await readFile('.local/discovery-external/bundle.json','utf8')));
await mkdir('.local/discovery-external',{recursive:true});
await writeFile('.local/discovery-external/public-report.json',JSON.stringify(report,null,2),{flag:'wx',mode:0o600});
console.log(JSON.stringify(report.summary));
if(process.env.GITHUB_STEP_SUMMARY){await writeFile(process.env.GITHUB_STEP_SUMMARY,'## Discovery collection\n\n'+Object.entries(report.summary).map(([k,v])=>`- ${k}: ${v??'not measured'}`).join('\n')+'\n\nCollection report only; submission is a separate step. No publication is authorized. Full source text is not included in the artifact.\n',{flag:'a'});}
// Daily intake must record each failed source alongside successful ones. All-
// failed collection still fails the workflow after those receipts are stored.
if(report.summary.sourcesFailed&&!args.includes('--allow-partial'))process.exitCode=1;
