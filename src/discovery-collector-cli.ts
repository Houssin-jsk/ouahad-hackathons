import {readFile,writeFile,mkdir,stat} from 'node:fs/promises';
import {resolve,relative,isAbsolute,dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {collectExternal,collectionSources,sendExternal} from './discovery/collector.ts';
import {validateIntake,type IntakeBatch} from './discovery/intake-contract.ts';
import {collectDaily,sendDaily} from './discovery/daily.ts';

async function main(){
 const [command,...args]=process.argv.slice(2);if(!['collect','send','sources'].includes(command??''))throw new Error('Use sources, collect --output .local/bundle.json [--profile daily | --sources id,id] [--recorded public-responses.json], or send [--profile daily] --file .local/bundle.json');
 if(command==='sources'){if(args.length)throw new Error('Unexpected argument');console.log(JSON.stringify(collectionSources().map(s=>({id:s.id,url:s.url,adapter:s.adapter})),null,2));return;}
 const options:Record<string,string>={};for(let i=0;i<args.length;i+=2){const k=args[i],v=args[i+1];if(!k||!v||!['--output','--sources','--recorded','--file','--verify','--profile'].includes(k)||options[k])throw new Error('Invalid CLI options');options[k]=v;}
 const daily=options['--profile']==='daily';if(options['--profile']&&!daily||daily&&(options['--sources']||options['--verify']))throw Error('Use the fixed daily profile without custom sources or verification');
 const file=resolve(options[command==='collect'?'--output':'--file']??''),rel=relative(resolve('.local'),file);if(!rel||isAbsolute(rel)||rel.startsWith('..'))throw new Error('Use an explicit file under .local');
 if(command==='collect'){
  if(options['--file'])throw new Error('Unexpected file option');let fetcher:typeof fetch=fetch;let mode:'live'|'recorded'='live';
  if(options['--recorded']){const p=resolve(options['--recorded']);if((await stat(p)).size>16*1024*1024)throw new Error('Recorded public-response file too large');const map=JSON.parse(await readFile(p,'utf8')) as Record<string,{status:number;body:string}>;fetcher=async url=>{const r=map[String(url)];if(!r)throw new Error('No recorded response');return new Response(r.body,{status:r.status});};mode='recorded';}
  const gh=process.env.GITHUB_ACTIONS==='true'&&/^\d+$/.test(process.env.GITHUB_RUN_ID??'')&&/^\d+$/.test(process.env.GITHUB_RUN_ATTEMPT??'');const runId=gh?`gh_${process.env.GITHUB_RUN_ID}_${process.env.GITHUB_RUN_ATTEMPT}`:randomUUID();
  const report=daily?await collectDaily({runId,mode,...options['--recorded']?{fetcher}:{}}):await collectExternal({ids:options['--sources']?.split(','),runId,fetcher,mode,verify:options['--verify']==='yes',verifierKey:options['--verify']==='yes'?process.env.AUTOMATION_VERIFIER_SECRET:undefined});const body=JSON.stringify(report,null,2);if(Buffer.byteLength(body)>2097152)throw new Error('Public bundle exceeds 2MiB; choose fewer sources');await mkdir(dirname(file),{recursive:true});await writeFile(file,body,{flag:'wx',mode:0o600});
  console.log(JSON.stringify({mode,runId:report.runId,batches:report.batches.length,results:report.results,metrics:report.metrics}));
 }else{
  if(Object.keys(options).some(k=>!['--file','--profile'].includes(k)))throw new Error('Unexpected send option');if((await stat(file)).size>2097152)throw new Error('Bundle exceeds 2MiB');const report=JSON.parse(await readFile(file,'utf8')) as {version:number;runId:string;batches:unknown[]};if(report.version!==1||!Array.isArray(report.batches)||!report.batches.length||report.batches.length>320)throw new Error('Invalid public bundle');
  const batches=report.batches.map(b=>validateIntake(b)) as IntakeBatch[];if(batches.some(b=>b.runId!==report.runId))throw new Error('Bundle run mismatch');const target={url:process.env.DISCOVERY_INTAKE_URL??'',secret:process.env.DISCOVERY_INTAKE_SECRET??''};console.log(JSON.stringify(await(daily?sendDaily(report,target):sendExternal(batches,target))));
 }
}
main().catch(error=>{const message=error instanceof Error&&/^Intake rejected batch \(HTTP \d{3}\)/.test(error.message)?error.message:'Discovery collector failed; check CLI options, source selection, intake configuration or the saved public bundle. No payload or credential details were logged.';console.error(message);process.exitCode=1;});
