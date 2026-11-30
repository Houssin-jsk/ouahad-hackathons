import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {rehearseDaily} from '../scripts/rehearse-daily.ts';

test('hosted rehearsal harness uses existing loopback APIs/D1 and exports no credentials or evidence text',async()=>{
 const index=await readFile('test/fixtures/discovery21/hcp-tanger.html','utf8');
 const collectionFetch:typeof fetch=async input=>new Response(String(input).endsWith('/robots.txt')?'User-agent: *\nAllow: /':String(input).includes('hcp.ma')?index:'<main>No relevant announcements</main>');
 const verificationFetch:typeof fetch=async input=>new Response(String(input).endsWith('/robots.txt')?'User-agent: *\nAllow: /':'<main><h1>Datathon Data-Territoires 2026</h1><p>Application deadline: 2026-10-30</p></main>');
 const r=await rehearseDaily({collectionFetch,verificationFetch,pause:async()=>{},runId:'rehearsal-fixture'});
 assert.equal(r.destination,'runner-local-isolated-D1');assert.equal(r.sourceMode,'recorded-test');assert.equal(r.collection.distinctCandidateIdentities,1);assert.equal(r.receipts.accepted,3);assert.equal(r.replayed.replayed,3);assert.equal(r.verification.accepted,1);assert.equal(r.verification.replayed,1);assert.equal(r.verification.replayRequests,0);assert.equal(r.productionAccess,false);assert.equal(r.deskRendered,true);assert.equal(r.email,false);assert.ok(Object.values(r.unchangedEmptyTables).every(n=>n===0));
 assert.doesNotMatch(JSON.stringify(r),/Authorization|Cookie|csrf|token_hash|PRIVATE_|sourceText|ruleExcerpts|attestation/);
 const workflow=(await readFile('.github/workflows/external-collector-dry-run.yml','utf8')).replace(/\r\n/g,'\n');const job=workflow.slice(workflow.indexOf('\n  rehearsal:\n'));assert.match(job,/inputs.rehearsal_sha/);assert.match(job,/refs\/heads\/dev\/daily-discovery-verification/);assert.match(job,/github.actor_id == '173981904'/);assert.doesNotMatch(job,/secrets\.|environment:/);assert.match(job,/timeout-minutes: 5/);assert.match(job,/persist-credentials: false/);assert.doesNotMatch(workflow,/^\s+(schedule|cron):/m);
});
