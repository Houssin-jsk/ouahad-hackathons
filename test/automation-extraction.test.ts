import assert from 'node:assert/strict';
import {test} from 'node:test';
import {documentProof,primaryRegion} from '../src/automation/collect-verification.ts';
import {extractDocumentClaims,extractVerification} from '../src/automation/verification.ts';
const at='2026-11-27T22:14:54.452Z';

test('announcement selection avoids UCA sidebar cards and GitHub author biographies',()=>{
 const uca='<script>const fake="<h1>Script text is not a heading</h1>";</script><article><h2>Unrelated sidebar</h2>Other news</article><h1>Water4Future</h1><p>Dates : 23 et 24 novembre 2026</p><article>Unrelated later item</article>';
 const proof=documentProof(uca,'https://cim.uca.ma/example',at,'recorded'),claims=extractDocumentClaims(proof);assert.equal(claims.facts.title,'Water4Future');assert.equal(claims.facts.eventEnd,'2026-11-24');assert.ok(!proof.text.includes('Unrelated'));
 const github='<main><h1>Game Off 2026</h1><section>Event announcement</section><article class="author-bio">Writer biography</article></main>';assert.ok(primaryRegion(github).region.includes('Event announcement'));assert.ok(!primaryRegion(github).region.includes('Writer biography'));
});

test('French application cutoffs and event dates are distinct; missing times stay date-only',()=>{
 const text='<article><h1>TechNovate</h1><p>qui se tiendra les 18 et 19 décembre 2026.</p><p>Date limite des inscriptions : 30 novembre 2026</p><p>Formulaire de candidature : https://forms.gle/9aLeUierBvkDkW259</p><p>équipes de 4 membres exactement</p></article>';
 const p=documentProof(text,'https://fsa.uiz.ac.ma/news/251d422a-ad8c-49ac-9466-94688d8d6774',at,'recorded'),f=extractDocumentClaims(p).facts;assert.equal(f.registrationDeadline,'2026-11-30');assert.equal(f.eventStart,'2026-12-18');assert.equal(f.eventEnd,'2026-12-19');assert.equal(f.applicationUrl,'https://forms.gle/9aLeUierBvkDkW259');assert.equal(f.restrictions,'restricted');assert.equal(f.timeZone,undefined);assert.equal(f.registrationStatus,undefined);assert.equal(f.submissionDeadline,undefined);assert.throws(()=>extractVerification('hcp-tanger',p.url,p),/Unaudited/);
 const add=documentProof('<p>appel à candidatures en renseignant le formulaire, au plus tard le vendredi 20 novembre 2026 (avant 16h30).</p>','https://data.gov.ma/fr/actualites/example',at,'recorded');assert.equal(extractDocumentClaims(add).facts.registrationDeadline,'2026-11-20');assert.equal(extractDocumentClaims(add).facts.timeZone,undefined);
});

// Reconstructed public JSON-LD facts, explicitly recorded. This is a parsing
// regression, never a live proof or a fabricated publishable event.
const event={ '@type':'Event',name:'ML Challenge',startDate:'2026-12-03T04:30:00.000Z',endDate:'2026-12-09T12:30:00.000Z',organizer:{'@id':'https://hack4hack.com/#organization'},audience:{audienceType:'Students, Professionals'},eventAttendanceMode:'https://schema.org/OnlineEventAttendanceMode',description:'Participants from any country are welcome.',offers:{availability:'https://schema.org/InStock',validThrough:'2026-12-02T18:29:00.000Z'},subEvent:[{name:'ML Challenge: Registration and team formation',startDate:'2026-11-07T06:30:00.000Z',endDate:'2026-12-02T18:29:00.000Z',url:'https://hack4hack.com/hackathons/ml-challenge-qg4o'}]};
const page=(e:unknown)=>`<script type="application/ld+json">${JSON.stringify(e)}</script><script type="application/ld+json">${JSON.stringify({'@graph':[{'@type':'Organization','@id':'https://hack4hack.com/#organization',name:'Hack4Hack'}]})}</script>`;

test('existing JSON-LD registration subevent and same-document organizer reference are extracted without APIs',()=>{
 const p=documentProof(page(event),'https://hack4hack.com/hackathons/ml-challenge-qg4o',at,'recorded'),f=extractDocumentClaims(p).facts;assert.equal(f.registrationDeadline,'2026-12-02T18:29:00.000Z');assert.equal(f.registrationStatus,'open');assert.equal(f.organizer,'Hack4Hack');assert.equal(f.format,'online');assert.equal(f.eligibility,'confirmed');assert.equal(f.restrictions,'restricted');assert.equal(p.mode,'recorded');assert.throws(()=>extractVerification('hack-club',p.url,p),/Unaudited/);
});

test('offer expiry alone, submission periods, missing availability and reversed windows cannot imply open registration',()=>{
 for(const e of [{...event,subEvent:[]},{...event,subEvent:[{...event.subEvent[0],name:'Submission period'}]},{...event,offers:{}},{...event,subEvent:[{...event.subEvent[0],startDate:'2026-12-04T18:29:00.000Z'}]}]){const f=extractDocumentClaims(documentProof(page(e),'https://hack4hack.com/hackathons/ml-challenge-qg4o',at,'recorded')).facts;assert.equal(f.registrationStatus,undefined);assert.equal(f.submissionDeadline,undefined);}
});

test('conflicting titles, deadlines and application links remain conflicts; unsafe anchors stay ignored',()=>{
 const html='<h1>Different title</h1>'+page(event)+'<a href="javascript:alert(1)">Register now</a><a href="https://hack4hack.com/other">Register now</a><p>Application deadline: 2026-12-01</p>';
 const claims=extractDocumentClaims(documentProof(html,'https://hack4hack.com/hackathons/ml-challenge-qg4o',at,'recorded'));for(const field of ['title','applicationUrl','registrationDeadline'])assert.ok(claims.conflicts.includes(field));assert.ok(!JSON.stringify(claims).includes('javascript:'));
});

test('unknown cutoffs and invalid calendar dates are never replaced by a submission date',()=>{
 const p=documentProof('<h1>Game Off 2026</h1><p>Project submission deadline: 2026-12-01</p>','https://github.blog/open-source/gaming/game-off-2026-the-theme-is-shift/',at,'recorded'),f=extractDocumentClaims(p).facts;assert.equal(f.submissionDeadline,'2026-12-01');assert.equal(f.registrationDeadline,undefined);assert.equal(f.registrationStatus,undefined);
 const conditional=extractDocumentClaims(documentProof(page({...event,description:'Participants from any country are welcome, except Morocco.'}),'https://hack4hack.com/hackathons/ml-challenge-qg4o',at,'recorded'));assert.equal(conditional.facts.eligibility,undefined);assert.ok(conditional.conflicts.includes('eligibility_conditions_need_review'));
 assert.throws(()=>extractDocumentClaims(documentProof('<p>Date limite des inscriptions : 31 novembre 2026</p>',p.url,at,'recorded')));
});
