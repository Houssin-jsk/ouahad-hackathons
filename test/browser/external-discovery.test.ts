import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {chromium} from 'playwright';
import {fixtureDatabase,applicationSnapshot} from '../../scripts/migration-fixture.ts';
import {migrate} from '../../src/local-d1.ts';
import {listenCatalog} from '../../src/web/server.ts';
import {privateText} from '../../src/web/private-i18n.ts';
import {deskInbox} from '../../src/discovery/read.ts';

test('real CLI → signed HTTP intake → local D1 → owner Desk; replay and existing catalog/private preservation',{timeout:120000},async t=>{
 const r=await fixtureDatabase();t.after(r.close);await migrate(r.db);const secret=randomBytes(32).toString('hex');const prior=process.env.NODE_ENV;process.env.NODE_ENV='development';const app=await listenCatalog(r.db,{port:0,authEnvironment:{AUTH_MODE:'demo',DISCOVERY_INTAKE_ENABLED:'true',DISCOVERY_INTAKE_SECRET:secret,DISCOVERY_INTAKE_ALLOW_RECORDED:'true'},discovery:{owners:['dev-aya'],replay:true}});if(prior===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=prior;t.after(app.close);
 const browser=await chromium.launch({channel:'chrome'});t.after(()=>browser.close());const page=await browser.newPage();await page.goto(app.url+'/admin/discovery');await page.getByRole('button',{name:privateText.en.signin,exact:true}).click();await page.waitForURL(u=>u.pathname==='/admin/discovery');
 const original=await applicationSnapshot(r.db);const protectedNames=Object.keys(original.tables).filter(n=>/^(?:private_|provider_|auth_|email_|local_email|live_email|stage_reminders|reminder_outbox|competitions|editions|edition_revisions|stages|owner_actions)/.test(n));
 await mkdir('.local/external-discovery',{recursive:true});const capture=resolve('.local/external-discovery/browser-public-responses.json'),file=resolve('.local/external-discovery/e2e-'+randomUUID()+'.json');
 const urls=['https://cim.uca.ma/feed/','https://hackclub.com/api/v1/events','https://www.hcp.ma/region-tanger/search/datathon/'],paths=['test/fixtures/uca-rss.xml','test/fixtures/hack-club.json','test/fixtures/discovery21/hcp-tanger.html'];const map:Record<string,{status:number;body:string}>={};for(let i=0;i<urls.length;i++){map[urls[i]!]={status:200,body:await readFile(paths[i]!,'utf8')};map[new URL('/robots.txt',urls[i]!).href]={status:200,body:'User-agent: *\nAllow: /'};}await writeFile(capture,JSON.stringify(map));
 const cli=promisify(execFile),args=['src/discovery-collector-cli.ts'];const env={PATH:process.env.PATH,SYSTEMROOT:process.env.SYSTEMROOT,LOCALAPPDATA:process.env.LOCALAPPDATA,TEMP:process.env.TEMP,NODE_ENV:'development',DISCOVERY_INTAKE_URL:app.url+'/api/discovery/intake',DISCOVERY_INTAKE_SECRET:secret};
 const collected=JSON.parse((await cli(process.execPath,[...args,'collect','--sources','uca-rss,hack-club,hcp-tanger','--recorded',capture,'--output',file],{env,windowsHide:true})).stdout);assert.equal(collected.batches,5);
 const first=JSON.parse((await cli(process.execPath,[...args,'send','--file',file],{env,windowsHide:true})).stdout),second=JSON.parse((await cli(process.execPath,[...args,'send','--file',file],{env,windowsHide:true})).stdout);assert.deepEqual(first,{accepted:5,replayed:0});assert.deepEqual(second,{accepted:5,replayed:5});
 const after=await applicationSnapshot(r.db);for(const n of protectedNames)assert.deepEqual(after.tables[n],original.tables[n],n+' changed during collection');assert.equal(after.foreignKeyViolations,0);
 await page.goto(app.url+'/admin/discovery/inbox');assert.equal((await deskInbox(r.db)).rows.length>0,true);await page.getByRole('link',{name:'Datathon Data-Territoires 2026',exact:true}).click();await page.locator('.desk-evidence').first().locator('summary').click();assert.match(await page.locator('body').innerText(),/hcp\.ma|Recorded|recorded/);assert.equal(await page.locator('a[href^="https://www.hcp.ma/"]').count()>0,true);await page.screenshot({path:'.local/external-discovery/desk-e2e.png',fullPage:true});
 const b=JSON.parse(await readFile(file,'utf8')).batches;const api=b.find((x:any)=>x.source==='hack-club');const facts=await r.db.prepare('SELECT observation FROM source_evidence WHERE source=? AND external_id=?').bind(api.source,api.candidate.externalId).first<string>('observation');assert.deepEqual(JSON.parse(facts!).moroccoEligibility,{status:'unknown'});assert.equal(JSON.parse(facts!).registrationStatus,'unknown');assert.equal(JSON.parse(facts!).registrationDeadline,undefined);
 const stranger=await browser.newPage();await stranger.goto(app.url+'/admin/discovery');await stranger.getByLabel(privateText.en.identity,{exact:true}).selectOption('dev-sami');await stranger.getByRole('button',{name:privateText.en.signin,exact:true}).click();await stranger.waitForURL(u=>u.pathname==='/admin/discovery');assert.match(await stranger.locator('body').innerText(),/not an owner/);
 const report={checkedAt:new Date().toISOString(),mode:'recorded-official-reference-fixtures',pipeline:'CLI → authenticated HTTP → real local D1 → owner browser Desk',sources:collected.results,first,repeat:second,protectedTableHashesPreserved:protectedNames.length,editions:after.tables.editions!.count,publicationCountUnchanged:true,foreignKeyViolations:0,ownerDeskVisible:true,nonOwnerDenied:true,screenshot:'.local/external-discovery/desk-e2e.png'};await writeFile('.local/external-discovery/e2e-report.json',JSON.stringify(report,null,2));
});
