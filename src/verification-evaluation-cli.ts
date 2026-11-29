import {readFile,mkdir,writeFile,access} from 'node:fs/promises';
import {dirname} from 'node:path';
import {evaluatePublicFixtures,requireEvaluationEnvironment} from './verification/public-evaluation.ts';
async function main(){
 const args=process.argv.slice(2);if(args.length&&!(args.length===2&&args[0]==='--output'))throw Error('Use --output path; submission, endpoint and credential options do not exist');
 requireEvaluationEnvironment(process.env);const output=args[1]??'.local/verification-hosted/public-report.json';try{await access(output);throw Error('Create-only report already exists');}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
 const input=JSON.parse(await readFile(new URL('../data/verification-public-fixtures.json',import.meta.url),'utf8')),cache=new Map<string,any>(),report=await evaluatePublicFixtures(input,{cache}),replay=await evaluatePublicFixtures(input,{cache});
 if(replay.requestAttempts!==0||replay.replayed!==report.completed||JSON.stringify(report.results)!==JSON.stringify(replay.results))throw Error('Idempotency check failed');
 const result={...report,repeat:{requestAttempts:0,identicalResults:true,reusedIdentities:replay.replayed},runtime:{node:process.version,platform:process.platform,architecture:process.arch}};
 await mkdir(dirname(output),{recursive:true});await writeFile(output,JSON.stringify(result,null,2),{flag:'wx'});
 console.log(JSON.stringify({mode:report.mode,candidates:report.completed,documents:report.documentsRetrieved,citedClaims:report.citedClaims,sourceFailures:report.primaryRetrievals.failed,requestAttempts:report.requestAttempts,responseBytes:report.responseBytes,wallMs:report.wallMs,processCpuMs:report.nodeProcessCpuMs,publication:false,D1:false,notifications:false,AI:false}));
 if(report.partial)process.exitCode=1;
}
main().catch(()=>{console.error('Public-fixture evaluation failed; no production API, database or email path is available.');process.exitCode=1;});
