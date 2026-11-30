import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium,webkit} from 'playwright';
import {verificationFixture,at,fixtureFetch} from '../helpers/verification.ts';
import {verifyCandidate} from '../../src/verification/runner.ts';
import {listenCatalog} from '../../src/web/server.ts';
import {privateText} from '../../src/web/private-i18n.ts';
for(const engine of ['Chrome','WebKit'])test('verification evidence in EN/FR/AR, RTL, mobile, keyboard and owner isolation — '+engine,{timeout:90000},async t=>{
 const r=await verificationFixture();t.after(r.close);const claim=await(await r.call('claim',{version:1,runId:'browser-verification',limit:1})).json() as any,a=claim.candidates[0],v=await verifyCandidate(a,{fetcher:fixtureFetch,clock:()=>at,pause:async()=>{}});
 assert.equal((await r.call('results',{version:1,runId:'browser-verification',candidateId:a.id,fingerprint:a.fingerprint,documents:v.documents,stop:v.stop,metrics:v.metrics})).status,200);
 const previous=process.env.NODE_ENV;process.env.NODE_ENV='development';const app=await listenCatalog(r.db,{port:0,now:()=>at,authEnvironment:{AUTH_MODE:'demo'},discovery:{owners:['dev-aya'],verification:true,automation:{publicationAvailable:false,notificationLiveAvailable:false}}});if(previous===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=previous;t.after(app.close);
 const browser=engine==='Chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch();t.after(()=>browser.close());const page=await browser.newPage();page.setDefaultTimeout(10000);const path='/admin/discovery/candidates/'+a.id;
 await page.goto(app.url+path);await page.getByRole('button',{name:privateText.en.signin,exact:true}).click();await page.waitForURL(u=>u.pathname===path);
 for(const lang of ['en','fr','ar']){
  await page.goto(app.url+path+'?lang='+lang);assert.equal(await page.locator('html').getAttribute('lang'),lang);assert.equal(await page.locator('html').getAttribute('dir'),lang==='ar'?'rtl':'ltr');
  assert.equal(await page.locator('.desk-section details[open]').count()>=1,true);assert.ok(await page.locator('a[href="https://www.hcp.ma/region-tanger/verification-regression"]').count()>0);
  assert.equal(await page.locator('.desk-section').filter({hasText:lang==='ar'?'التحقق المستقل':lang==='fr'?'Vérification autonome':'Autonomous verification'}).count(),1);
  for(const width of [1280,320,390]){await page.setViewportSize({width,height:850});await page.evaluate(()=>document.fonts.ready);if(!await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)){console.log(JSON.stringify(await page.evaluate(()=>[...document.querySelectorAll('body *')].map(e=>({tag:e.tagName,c:e.className,r:e.getBoundingClientRect().right,w:e.getBoundingClientRect().width,t:e.childElementCount===0?e.textContent?.slice(0,65):''})).filter(e=>e.r>innerWidth+1).slice(-12))));await page.screenshot({path:'.local/verification/overflow.png',fullPage:true});}assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,lang+' '+width);}
  await page.evaluate(()=>document.documentElement.style.fontSize='200%');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await page.keyboard.press('Tab');assert.ok(await page.evaluate(()=>document.activeElement?.tagName!=='BODY'));await page.evaluate(()=>document.documentElement.style.fontSize='');
  await mkdir('.local/verification/screenshots',{recursive:true});await page.screenshot({path:`.local/verification/screenshots/${engine}-${lang}.png`,fullPage:true});await page.getByRole('heading',{name:lang==='ar'?'التحقق المستقل':lang==='fr'?'Vérification autonome':'Autonomous verification',exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:`.local/verification/screenshots/${engine}-${lang}-panel.png`});
 }
 const anonymous=await browser.newContext();assert.equal((await anonymous.request.post(app.url+'/api/discovery/verification/claim',{data:{version:1,runId:'browser-unauthorized',limit:1}})).status(),404,'API is separately disabled in this UI-only preview');
 const stranger=await browser.newContext(),other=await stranger.newPage();await other.goto(app.url+path);await other.getByLabel(privateText.en.identity,{exact:true}).selectOption('dev-sami');await other.getByRole('button',{name:privateText.en.signin,exact:true}).click();await other.waitForURL(u=>u.pathname===path);assert.equal((await other.request.get(app.url+path)).status(),403);assert.equal((await other.request.get(app.url+'/admin/discovery/verification')).status(),403);
 assert.equal(await r.db.prepare('SELECT count(*) AS n FROM publication_notifications').first('n'),0);assert.equal(await r.db.prepare('SELECT count(*) AS n FROM email_deliveries').first('n'),0);
});
