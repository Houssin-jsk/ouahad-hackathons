import {mkdir,writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import {runVerification,runnerOrigin} from './verification/client.ts';
async function main(){
 const args=process.argv.slice(2),options=new Map<string,string>();let submit=false,local=false,daily=false;
 while(args.length){const key=args.shift()!;if(key==='--submit'){submit=true;continue;}if(key==='--daily'){daily=true;continue;}if(key==='--local'){local=true;continue;}const value=args.shift();if(!['--run-id','--limit','--candidates','--checkpoint','--output'].includes(key)||!value||options.has(key))throw Error('Use --run-id ID [--limit 1..4] [--daily | --candidates e-1,e-2] [--submit] [--local] [--output path] [--checkpoint path]');options.set(key,value);}
 const runId=options.get('--run-id')??`manual-${Date.now()}`;if(!/^[a-zA-Z0-9_-]{1,100}$/.test(runId))throw Error('Invalid run ID');
 const limit=Number(options.get('--limit')??2);if(!Number.isInteger(limit)||limit<1||limit>4)throw Error('Limit must be 1..4');
 const origin=runnerOrigin(process.env.VERIFICATION_RUNNER_ORIGIN??'',local),secret=process.env.VERIFICATION_RUNNER_SECRET??'',output=options.get('--output')??`.local/verification/${runId}-report.json`;
 if(daily&&options.has('--candidates'))throw Error('Daily selection does not accept fixed candidate IDs');
 const report=await runVerification({origin,secret,runId,submit,limit,daily,candidateIds:options.get('--candidates')?.split(','),checkpoint:options.get('--checkpoint')??`.local/verification/${runId}-checkpoint.json`});
 await mkdir(dirname(output),{recursive:true});await writeFile(output,JSON.stringify(report,null,2),{flag:'wx',mode:0o600});
 // Logs contain aggregate public-source counts only. No secret, response bodies,
 // account data, headers or authentication failure details are printed.
 console.log(JSON.stringify({runId,assigned:report.assigned,completed:report.completed,accepted:report.accepted,partial:report.partial,submitted:submit,externalRequests:report.externalRequests,durationMs:report.durationMs,publication:false,AI:false}));
}
main().catch(error=>{const status=/Verification API HTTP (\d{3})/.exec(String(error))?.[1],code=status?'API_'+status:/budget exhausted/i.test(String(error))?'RUN_BUDGET':'CONFIGURATION_OR_TRANSPORT';console.error(`Verification run failed (${code}). No publication or email was attempted. Check configuration and the local checkpoint privately.`);process.exitCode=1;});
