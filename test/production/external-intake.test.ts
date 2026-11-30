import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import {openProductionPreview} from '../../src/production-preview.ts';
import {migrate} from '../../src/local-d1.ts';
import {collectExternal} from '../../src/discovery/collector.ts';
import {signingHeaders,batchId} from '../../src/discovery/intake-contract.ts';

test('actual built application Worker: dedicated intake auth, production replay policy, idempotency and owner boundary',async t=>{
 const secret=randomBytes(32).toString('hex'),runtime=await openProductionPreview(false,0,{DISCOVERY_INTAKE_ENABLED:'true',DISCOVERY_INTAKE_SECRET:secret});t.after(()=>runtime.dispose());const db=await runtime.getD1Database('DB');await migrate(db);const origin=(await runtime.ready).origin;
 const text=await readFile('test/fixtures/uca-rss.xml','utf8'),report=await collectExternal({ids:['uca-rss'],runId:randomUUID(),mode:'recorded',fetcher:async url=>new Response(String(url).endsWith('/robots.txt')?'User-agent: *\nAllow: /':text),pause:async()=>{}});const recorded={...report.batches[0]!,parts:1,part:0};
 const post=(b:typeof recorded,key=secret)=>{const body=JSON.stringify(b);return fetch(origin+'/api/discovery/intake',{method:'POST',headers:signingHeaders(key,batchId(b),body),body});};
 assert.equal((await post(recorded)).status,400,'production handler rejects reference imports even with a valid machine key');
 // Simulation of an authenticated live collector envelope, entirely in local D1.
 const b={...recorded,retrieval:{...recorded.retrieval,mode:'live' as const}};assert.equal((await post(b,randomBytes(32).toString('hex'))).status,401);assert.equal((await post(b)).status,200);assert.equal((await (await post(b)).json() as any).replay,true);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM source_evidence').first())?.n,1);assert.equal((await db.prepare('SELECT count(*) AS n FROM editions').first())?.n,0);assert.equal((await fetch(origin+'/admin/discovery',{redirect:'manual'})).status,404);assert.ok(!(await (await fetch(origin+'/')).text()).includes(b.candidate!.title));
});
