import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {collectionReport} from '../src/discovery/collection-report.ts';
const report=collectionReport(JSON.parse(await readFile('.local/discovery-external/bundle.json','utf8')));
await mkdir('.local/discovery-external',{recursive:true});
await writeFile('.local/discovery-external/public-report.json',JSON.stringify(report,null,2),{flag:'wx',mode:0o600});
console.log(JSON.stringify(report.summary));
if(process.env.GITHUB_STEP_SUMMARY){await writeFile(process.env.GITHUB_STEP_SUMMARY,'## Collection-only discovery\n\n'+Object.entries(report.summary).map(([k,v])=>`- ${k}: ${v??'not measured'}`).join('\n')+'\n\nNo candidates submitted. Full source text is not included in the artifact.\n',{flag:'a'});}
if(report.summary.sourcesFailed)process.exitCode=1;
