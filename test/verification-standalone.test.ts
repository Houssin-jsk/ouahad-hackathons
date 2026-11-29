import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {evaluatePublicFixtures,publicFixtureSet,requireEvaluationEnvironment} from '../src/verification/public-evaluation.ts';
import {isPublicAddress,dnsDecision} from '../src/verification/public-fetch.ts';
const at=new Date('2026-11-29T12:00:00Z'),url='https://www.hcp.ma/region-tanger/standalone-unit-fixture',title='Synthetic verifier unit fixture';
const entry={id:'unit-fixture',source:'hcp-tanger',title,eventUrl:url,category:'morocco'};
const fixture=()=>({version:1,provenance:'Synthetic unit test, never public catalog data',candidates:[entry,entry],priorPublicReferences:[]});
const html=(page='primary')=>page==='primary'?`<main><h1>${title}</h1><p>Registration status: Open</p><p>Application deadline: 2026-12-25</p><p>Eligibility restrictions: None</p><p>All rounds are free</p><a href="${url}/register">Register now</a><a href="${url}/rules">Rules</a><script type="application/ld+json">${JSON.stringify({'@type':'Event',name:title,organizer:{name:'Synthetic organizer'},startDate:'2026-12-28',endDate:'2026-12-29',eventAttendanceMode:'https://schema.org/OfflineEventAttendanceMode',location:{address:{addressLocality:'Tanger',addressCountry:'MA'}}})}</script></main>`:`<main><h1>${page}</h1><p>Eligibility restrictions: None</p><p>All rounds are free</p>${page==='register'?'<p>Registration status: Open</p>':''}</main>`;
const mock:typeof fetch=async input=>new Response(String(input).endsWith('/robots.txt')?'User-agent: *\nAllow: /':html(String(input).endsWith('/register')?'register':String(input).endsWith('/rules')?'rules':'primary'));
test('public fixtures are source-approved, bounded, strictly public fields and deterministically deduplicated',async()=>{
 const actual=publicFixtureSet(JSON.parse(await readFile('data/verification-public-fixtures.json','utf8')));assert.equal(actual.unique.length,4);assert.equal(actual.duplicatesRemoved,1);
 assert.throws(()=>publicFixtureSet({...fixture(),candidates:[{...entry,eventUrl:'https://127.0.0.1/'}]}));assert.throws(()=>publicFixtureSet({...fixture(),candidates:[{...entry,ownerUserId:'private'}]}));assert.throws(()=>publicFixtureSet({...fixture(),candidates:[entry,{...entry,title:'Conflicting identity'}]}));
});
test('public DNS prefix correction preserves private/reserved denial, all-answer checks and normalized IPv6',()=>{
 for(const ip of ['192.0.66.2','192.0.1.1','1.1.1.1','2606:4700:4700::1111'])assert.equal(isPublicAddress(ip),true,ip);
 for(const ip of ['0.0.0.0','10.1.1.1','100.64.1.1','127.0.0.1','169.254.169.254','172.16.1.1','192.0.0.1','192.0.2.1','192.168.1.1','192.88.99.1','198.18.0.1','198.51.100.1','203.0.113.1','224.0.0.1','255.255.255.255','::1','fc00::1','fe80::1','::ffff:127.0.0.1','2001::1','2001:0000:0000:0000:0000:0000:0000:0001','2001:db8::1','2002::1','3fff::1'])assert.equal(isPublicAddress(ip),false,ip);
 const decision=dnsDecision('public.example',[{address:'192.0.66.2',family:4},{address:'127.0.0.1',family:4}]);assert.equal(decision.decision,'blocked');assert.equal(decision.blockedCount,1);assert.deepEqual(decision.publicAddresses,['192.0.66.2']);assert.ok(!JSON.stringify(decision).includes('127.0.0.1'));
});
test('retrieval/verification is idempotent, evidence is preserved and publication stays forbidden',async()=>{
 let calls=0;const cache=new Map(),fetcher:typeof fetch=async(input,init)=>{calls++;return mock(input,init);},r=await evaluatePublicFixtures(fixture(),{fetcher,clock:()=>at,pause:async()=>{},cache});
 assert.equal(r.completed,1);assert.equal(r.documentsRetrieved,3);assert.equal(r.requestAttempts,4);assert.equal(r.results[0].summary.outcome,'facts-verified');assert.equal(r.results[0].summary.facts.registrationDeadline,'2026-12-25');assert.equal(r.results[0].summary.facts.timeZone,undefined);assert.equal(r.results[0].summary.facts.submissionDeadline,undefined);assert.equal(r.results[0].summary.facts.eligibility,undefined);
 assert.ok(r.results[0].summary.documents.every((d:any)=>/^[a-f0-9]{64}$/.test(d.responseHash)&&d.url.startsWith(url)));const again=await evaluatePublicFixtures(fixture(),{fetcher,clock:()=>at,pause:async()=>{},cache});assert.equal(calls,4);assert.equal(again.requestAttempts,0);assert.deepEqual(again.results,r.results);assert.equal(r.results[0].summary.publication.allowed,false);assert.deepEqual(r.boundaries,{productionApiCalls:0,D1Access:false,publication:false,notifications:false,AI:false});
});
test('closed, incomplete, conflicting and inaccessible evidence remains unconfirmed; failures remain independent',async()=>{
 const missing=await evaluatePublicFixtures(fixture(),{fetcher:async input=>new Response(String(input).endsWith('/robots.txt')?'User-agent: *\nAllow: /':'<main><h1>'+title+'</h1></main>'),clock:()=>at,pause:async()=>{}});assert.equal(missing.factsVerified,0);assert.ok(missing.results[0].summary.missing.includes('registrationDeadline'));assert.equal(missing.results[0].summary.registration,'unverified');
 const conflict=await evaluatePublicFixtures(fixture(),{fetcher:async input=>new Response(String(input).endsWith('/robots.txt')?'User-agent: *\nAllow: /':String(input).endsWith('/rules')?html('rules').replace('</main>','Round 2 fee: US$10 per team outside India</main>'):html(String(input).endsWith('/register')?'register':'primary')),clock:()=>at,pause:async()=>{}});assert.ok(conflict.results[0].summary.conflicts.includes('fee_free_vs_paid_conflict'));assert.equal(conflict.factsVerified,0);
 const another={id:'uca-unit',source:'uca-rss',eventUrl:'https://cim.uca.ma/unit-test',title:'Synthetic closed event',category:'morocco'},both={...fixture(),candidates:[another,entry]},failure=await evaluatePublicFixtures(both,{fetcher:async(input,init)=>String(input).startsWith('https://cim.uca.ma')?new Response('User-agent: *\nDisallow: /'):mock(input,init),clock:()=>at,pause:async()=>{}});assert.equal(failure.completed,2);assert.equal(failure.results[0].stop,'access_restricted');assert.equal(failure.results[1].summary.outcome,'facts-verified');
 const closed=await evaluatePublicFixtures(fixture(),{fetcher:mock,clock:()=>new Date('2027-01-01T12:00:00Z'),pause:async()=>{}});assert.equal(closed.results[0].summary.registration,'closed');assert.ok(closed.results[0].summary.reasons.includes('registration_expired'));
});
test('no credentials, submission flag, endpoint or environment-based fallback is available to the CLI',async()=>{
 assert.doesNotThrow(()=>requireEvaluationEnvironment({}));for(const name of ['VERIFICATION_RUNNER_SECRET','RESEND_API_KEY','CLOUDFLARE_API_TOKEN','OUAHAD_D1_PATH'])assert.throws(()=>requireEvaluationEnvironment({[name]:'do-not-log'}));
 await assert.rejects(()=>promisify(execFile)(process.execPath,['src/verification-evaluation-cli.ts','--submit'],{env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot},windowsHide:true}));
 const workflow=await readFile('.github/workflows/external-collector-dry-run.yml','utf8');assert.ok(!/secrets\.|environment:|schedule:|push:|workflow_call:|pull_request:|\bdeploy\b|cloudflare/i.test(workflow.replace(/^#.*$/gm,'')));assert.ok(workflow.includes('workflow_dispatch:'));assert.ok(workflow.includes('timeout-minutes: 5'));assert.ok(workflow.includes('contents: read'));
});
