import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {collectExternal,collectionSources} from '../src/discovery/collector.ts';
import {validateIntake} from '../src/discovery/intake-contract.ts';
import {collectionReport} from '../src/discovery/collection-report.ts';
const now=new Date('2026-11-27T12:00:00Z');
async function fixture(fail=false){const map:Record<string,string>={'https://hackclub.com/api/v1/events':await readFile('test/fixtures/hack-club.json','utf8'),'https://cim.uca.ma/feed/':await readFile('test/fixtures/uca-rss.xml','utf8'),'https://www.hcp.ma/region-tanger/search/datathon/':await readFile('test/fixtures/discovery21/hcp-tanger.html','utf8')};let requests=0;const fetcher:typeof fetch=async url=>{requests++;const u=String(url);return new Response(u.endsWith('/robots.txt')?'User-agent: *\nAllow: /':map[u]??'',{status:u.endsWith('/robots.txt')?200:fail&&u.includes('uca.ma')?503:map[u]?200:404});};return {fetcher,requests:()=>requests};}
test('standalone collection uses approved sources and preserves unknown facts and provenance',async()=>{
 const f=await fixture(),r=await collectExternal({ids:['uca-rss','hack-club','hcp-tanger'],runId:'standalone',fetcher:f.fetcher,clock:()=>now,pause:async()=>{},mode:'recorded'});
 assert.equal(r.results.reduce((n,s)=>n+s.candidates,0),5);assert.equal(f.requests(),6);
 for(const b of r.batches){assert.deepEqual(validateIntake(b,now),b);assert.equal(b.candidate?.registrationStatus,'unknown');assert.equal(b.candidate?.moroccoEligibility.status,'unknown');assert.equal('registrationDeadline' in b.candidate!,false);assert.match(b.retrieval.sha256,/^[a-f0-9]{64}$/);}
 assert.equal(collectionSources().length,10);assert.throws(()=>collectionSources(['not-approved']));
 const report=collectionReport(r,now);assert.equal(report.summary.distinctCandidateIdentities,5);assert.equal(report.summary.duplicateIdentitiesRemoved,0);assert.equal(report.summary.unknownRegistrationDeadlines,5);assert.equal(JSON.stringify(report).includes('sourceText'),false);
});
test('source failures are independent and retries bounded',async()=>{
 const f=await fixture(true),r=await collectExternal({ids:['uca-rss','hcp-tanger'],runId:'failure',fetcher:f.fetcher,clock:()=>now,pause:async()=>{}});
 assert.equal(r.results[0]!.outcome,'failed');assert.equal(r.results[0]!.error,'HTTP_503');assert.equal(r.results[0]!.requests,3);assert.equal(r.results[1]!.outcome,'success');assert.equal(f.requests(),5);assert.equal(collectionReport(r,now).summary.sourcesFailed,1);
});
test('robots restrictions stop collection, redirects are refused and origin budgets are bounded',async()=>{
 for(const policy of ['robots','redirect','oversize']){let calls=0;const fetcher:typeof fetch=async url=>{calls++;if(String(url).endsWith('/robots.txt'))return new Response(policy==='robots'?'User-agent: *\nDisallow: /':'User-agent: *\nAllow: /');return policy==='redirect'?new Response(null,{status:302,headers:{Location:'https://127.0.0.1/'}}):new Response('x',{headers:{'Content-Length':'99999999'}});};
 const r=await collectExternal({ids:['uca-rss'],runId:policy,fetcher,clock:()=>now,pause:async()=>{}});assert.equal(r.results[0]!.outcome,'failed');assert.equal(calls,policy==='robots'?1:2);}
});
test('unsafe fields and incomplete or mixed source manifests are rejected',async()=>{
 const f=await fixture(),r=await collectExternal({ids:['hcp-tanger'],runId:'validation',fetcher:f.fetcher,clock:()=>now,pause:async()=>{}}),b=r.batches[0]!;
 assert.throws(()=>validateIntake({...b,candidate:{...b.candidate,eventUrl:'http://127.0.0.1/admin'}},now));
 assert.throws(()=>validateIntake({...b,candidate:{...b.candidate,registrationStatus:'open'}},now));
 assert.throws(()=>validateIntake({...b,candidate:{...b.candidate,moroccoEligibility:{status:'confirmed'}}},now));
 assert.throws(()=>validateIntake({...b,publish:true},now));
 assert.throws(()=>collectionReport({...r,batches:[{...b,parts:2}]},now));
 assert.throws(()=>collectionReport({...r,runId:'other'},now));
});
test('CLI lists sources without credentials; submission is manual, owner/branch/revision guarded and separate from default collection',async()=>{
 const result=await promisify(execFile)(process.execPath,['src/discovery-collector-cli.ts','sources'],{env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot}});assert.equal(JSON.parse(result.stdout).length,10);
 const workflow=await readFile('.github/workflows/external-collector-dry-run.yml','utf8');assert.match(workflow,/workflow_dispatch:/);assert.match(workflow,/timeout-minutes: 5/);assert.match(workflow,/cancel-in-progress: false/);assert.match(workflow,/contents: read/);assert.match(workflow,/default: false/);
 assert.doesNotMatch(workflow,/\bschedule:|\bpull_request:|\bpush:/);assert.match(workflow,/!inputs.submit/);assert.match(workflow,/&& inputs.submit/);assert.match(workflow,/github.actor_id == '173981904'/);assert.match(workflow,/github.triggering_actor == 'Houssin-jsk'/);assert.match(workflow,/refs\/heads\/codex\/external-intake-release/);assert.match(workflow,/environment: discovery-intake/);assert.match(workflow,/test "\$GITHUB_SHA" = "\$APPROVED_SHA"/);assert.equal((workflow.match(/secrets\.DISCOVERY_INTAKE_SECRET/g)??[]).length,1);assert.match(workflow,/collect --sources hcp-tanger/);
 for(const action of workflow.matchAll(/uses: (\S+)/g))assert.match(action[1]!,/@[0-9a-f]{40}$/);
});
