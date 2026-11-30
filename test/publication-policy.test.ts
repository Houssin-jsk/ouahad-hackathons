import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registrationCutoff} from '../src/registration-cutoff.ts';
import {participationClaims} from '../src/participation.ts';
import {assessPublicationFacts} from '../src/automation/publication-facts.ts';
import {participationDisclosure} from '../src/web/catalog-page.ts';
import {documentProof} from '../src/automation/collect-verification.ts';
import {extractDocumentClaims} from '../src/automation/verification.ts';
import {readFile} from 'node:fs/promises';
const url='https://official.example/register',now=new Date('2026-11-28T12:00:00Z');
const publicConditions=()=>participationClaims('Eligible participants: Moroccan engineering students\nTeams of 2-4 members\nAll rounds are free',url);
const facts=()=>({title:'Policy rule regression',organizer:'Test organizer',eventStart:'2026-12-18',eventEnd:'2026-12-19',format:'in-person',countryCode:'MA',city:'Agadir',registrationDeadline:'2026-11-30',registrationStatus:'open',applicationUrl:url,participation:publicConditions()});

test('date-only policy retains null timezone and accepts documented conditional audiences, without optional prize/submission/hour fields',()=>{
 const f=facts();assert.deepEqual(assessPublicationFacts(f,'morocco',now).reasons,[]);assert.equal('timeZone' in f,false);assert.ok(f.participation.conditions.length);assert.equal(f.participation.audience,'Moroccan engineering students');
 assert.ok(assessPublicationFacts({...f,participation:participationClaims('Teams of 4 members. All rounds are free',url)},'morocco',now).reasons.includes('eligibility_audience_unverified'));
 assert.ok(assessPublicationFacts({...f,participation:participationClaims('Eligible participants: students\nAge restrictions TBA\nAll rounds are free',url)},'morocco',now).reasons.includes('material_conditions_unverified'));
});

test('international online eligibility must explicitly include Morocco independently of documented team/age conditions',()=>{
 const f={...facts(),format:'online'};assert.ok(assessPublicationFacts(f,'international-online',now).reasons.includes('morocco_eligibility_unverified'));assert.deepEqual(assessPublicationFacts({...f,eligibility:'confirmed'},'international-online',now).reasons,[]);
});

test('unknown-zone date-only final-day uncertainty starts at the earliest civil day and requires a newly observed open check',()=>{
 const date='2026-11-30',t=new Date('2026-11-29T10:01:00Z'),fresh={url,checkedAt:t.toISOString(),responseHash:'a'.repeat(64),status:'open' as const};
 assert.equal(registrationCutoff(date,null,new Date('2026-11-29T09:59:00Z')),'before');assert.equal(registrationCutoff(date,null,t),'uncertain');assert.equal(registrationCutoff(date,null,t,fresh,url),'fresh-open');
 assert.equal(registrationCutoff(date,null,t,{...fresh,checkedAt:'2026-11-29T09:59:00Z'},url),'uncertain');assert.equal(registrationCutoff(date,null,new Date('2026-11-29T10:17:00Z'),fresh,url),'uncertain');
 assert.equal(registrationCutoff(date,null,t,{...fresh,url:'https://other.example'},url),'uncertain');assert.equal(registrationCutoff(date,null,t,{...fresh,status:'closed'},url),'uncertain');assert.equal(registrationCutoff(date,null,new Date('2026-12-01T12:00:01Z'),fresh,url),'expired');
 const f=facts();assert.ok(assessPublicationFacts(f,'morocco',t).reasons.includes('final_day_open_unverified'));assert.deepEqual(assessPublicationFacts({...f,registrationCheck:fresh},'morocco',t).reasons,[]);
});

test('named-zone and exact cutoffs use their own clock; no Morocco offset is hardcoded',()=>{
 assert.equal(registrationCutoff('2026-11-30','Asia/Tokyo',new Date('2026-11-29T15:00:00Z')),'uncertain');
 assert.equal(registrationCutoff('2026-11-30T18:29:00Z',null,new Date('2026-11-30T18:28:59Z')),'before');assert.equal(registrationCutoff('2026-11-30T18:29:00Z',null,new Date('2026-11-30T18:29:00Z')),'expired');
});

test('entry-free never hides unknown later-round fees; mandatory scoped fees and monetary contradictions are retained',()=>{
 assert.equal(participationClaims('Eligible participants: students\nNo mandatory fees in any round. Prize: USD100 per team',url).fees.filter(f=>f.amount>0).length,0);
 const unknown=participationClaims('Eligible participants: professionals\nRegistration is free',url);assert.equal(unknown.feeCoverage,'entry-only');assert.ok(assessPublicationFacts({...facts(),participation:unknown},'morocco',now).reasons.includes('mandatory_fees_unverified'));
 const known=participationClaims('Eligible participants: professionals\nTwo 24-hour rounds. Registration and Round 1 are free. Round 2 fee: ₹299 per team in India, or US$10 per team outside India.',url);assert.equal(known.feeCoverage,'complete');assert.ok(known.fees.some(f=>f.currency==='USD'&&f.amount===10&&f.phase==='Round 2'&&f.scope==='Teams outside India'));
 const paid=participationClaims('Eligible participants: professionals\nAll-round mandatory fee: MAD100 per team',url);assert.equal(paid.feeCoverage,'complete');assert.deepEqual(assessPublicationFacts({...facts(),participation:paid},'morocco',now).reasons,[]);
 const currencyConflict=participationClaims('Eligible participants: professionals\nAll-round mandatory fee: MAD100 per team. All-round mandatory fee: EUR100 per team',url);assert.ok(currencyConflict.conflicts.includes('fee_currency_conflict'));
 const bad=participationClaims('Eligible participants: professionals\nAll rounds are free. Round 2 fee: US$10 per team outside India. Round 2 fee: US$20 per team outside India.',url);assert.ok(bad.conflicts.includes('fee_free_vs_paid_conflict'));assert.ok(bad.conflicts.includes('fee_amount_conflict'));assert.ok(assessPublicationFacts({...facts(),participation:bad},'morocco',now).reasons.includes('fee_amount_conflict'));
 for(const lang of ['en','fr','ar'] as const){const html=participationDisclosure({participation:known},lang);assert.ok(html.includes('USD'));assert.ok(html.includes('10'));assert.ok(html.includes('<bdi>'));assert.ok(html.includes('INR'));}
});

test('actual saved TechNovate and ML evidence retain material blockers; parser does not manufacture a real positive',async t=>{
 try{await readFile('.local/policy-v2/retrieval.json','utf8');}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT'){t.skip('Optional local primary-evidence captures are not present');return;}throw e;}
 for(const id of ['fsa','ml']){const meta=JSON.parse(await readFile('.local/policy-v2/retrieval.json','utf8')).records.find((r:{id:string})=>r.id===id);if(meta.outcome!=='success')continue;const proof=documentProof(await readFile('.local/policy-v2/'+id+'.html','utf8'),meta.url,meta.checkedAt,'recorded'),claims=extractDocumentClaims(proof),assessment=assessPublicationFacts(claims.facts,id==='fsa'?'morocco':'international-online',new Date(meta.checkedAt));
  assert.ok(assessment.reasons.length);assert.ok(!assessment.reasons.includes('deadline_zone_unknown'));if(id==='fsa'){assert.ok(assessment.reasons.includes('eligibility_audience_unverified'));assert.ok(assessment.reasons.includes('mandatory_fees_unverified'));}else{assert.equal(claims.facts.eligibility,'confirmed');assert.ok(assessment.participation!.fees.some(f=>f.currency==='USD'&&f.amount===10));assert.ok(assessment.reasons.includes('submission_instructions_conflict'));}}
});

test('manual owner drafting preserves fee/condition disclosures and changed fees require explicit acknowledgement',async()=>{
 const {assessedDraft,needsAcknowledgement}=await import('../src/discovery/review.ts');const {deskCandidate}=await import('../src/discovery/read.ts');const {openLocalD1,migrate}=await import('../src/local-d1.ts');const {evidenceStatement}=await import('../src/discovery/evidence-write.ts');const r=await openLocalD1(false);try{await migrate(r.db);await evidenceStatement(r.db,{source:'manual-policy-regression',externalId:'conditions',feedUrl:url,checkedAt:now.toISOString(),fields:{title:'Disclosure regression',eventUrl:url,category:'morocco',format:'in-person',countryCode:'MA',participation:publicConditions()}},null,null).run();const c=(await deskCandidate(r.db,'e-1'))!;const drafted=assessedDraft(c,new URLSearchParams({attest:'yes',evidenceUrl:url,category:'morocco',format:'in-person',countryCode:'MA'}),now);assert.deepEqual(drafted.row.participation,publicConditions());assert.ok(needsAcknowledgement({...c,approved:{...c.facts,participation:{...publicConditions(),fees:[]}}}));}finally{await r.close();}
});
