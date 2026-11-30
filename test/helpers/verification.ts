import {openLocalD1,migrate} from '../../src/local-d1.ts';
import {evidenceStatement} from '../../src/discovery/evidence-write.ts';
import {randomBytes} from 'node:crypto';
import {verificationApi} from '../../src/verification/api.ts';
import {signedHeaders,verificationBase} from '../../src/verification/contract.ts';
export const at=new Date('2026-11-28T12:00:00Z'),url='https://www.hcp.ma/region-tanger/verification-regression',title='Synthetic verification regression';
export async function verificationFixture(){
 const r=await openLocalD1(false);try{await migrate(r.db);await r.db.prepare("INSERT INTO private_users VALUES('usr_verification_owner','Private owner','provider'),('usr_other','Private other','provider')").run();
 await r.db.prepare("INSERT INTO private_entries VALUES('private-sentinel','usr_other',NULL,?,?)").bind(JSON.stringify({title:'PRIVATE_ENTRY_NOT_FOR_EXPORT'}),at.toISOString()).run();
 await r.db.prepare('UPDATE automation_control SET notifications_enabled=1').run();
 const add=async(n='one',eventUrl=url)=>{await evidenceStatement(r.db,{source:'hcp-tanger',externalId:n,feedUrl:'https://www.hcp.ma/region-tanger/search/datathon/',checkedAt:at.toISOString(),fields:{title:n==='one'?title:title+' '+n,eventUrl,category:'morocco',format:'unknown',registrationStatus:'unknown',moroccoEligibility:{status:'unknown'}}},null,null).run();return 'e-'+await r.db.prepare('SELECT max(id) AS n FROM discovery_evidence').first<number>('n');};
 const id=await add();await r.db.prepare("INSERT INTO discovery_reviews(candidate_id,state,version,assessment,actor_user_id,occurred_at,note) VALUES(?,'deferred',1,'{}','usr_verification_owner',?,'PRIVATE_OWNER_REVIEW_NOTE')").bind(id,at.toISOString()).run();
 const secret=randomBytes(32).toString('hex'),request=(action:string,body:object,now=at,key=secret)=>{const path=verificationBase+'/'+action,json=JSON.stringify(body);return new Request('https://catalog.example'+path,{method:'POST',headers:signedHeaders(key,path,json,now),body:json});};
 const call=(action:string,body:object,now=at)=>verificationApi(request(action,body,now),r.db,{secret},now);
 return {...r,id,secret,add,request,call};}catch(error){await r.close();throw error;}
}
export function fixtureHtml(kind='primary',extra=''){
 if(kind==='register')return `<main><h1>Registration</h1><p>Registration status: Open</p>${extra}</main>`;
 if(kind==='rules')return `<main><h1>Rules</h1><p>Eligibility restrictions: None</p><p>All rounds are free</p>${extra}</main>`;
 return `<main><h1>${title}</h1><p>Registration status: Open</p><p>Application deadline: 2026-12-25</p><p>Eligibility restrictions: None</p><p>All rounds are free</p><a href="${url}/register">Register now</a><a href="${url}/rules">Rules</a>${extra}<script type="application/ld+json">${JSON.stringify({'@type':'Event',name:title,organizer:{name:'Synthetic organizer'},startDate:'2026-12-28',endDate:'2026-12-29',eventAttendanceMode:'https://schema.org/OfflineEventAttendanceMode',location:{address:{addressLocality:'Tanger',addressCountry:'MA'}}})}</script></main>`;
}
export const fixtureFetch:typeof fetch=async input=>new Response(String(input).endsWith('/robots.txt')?'User-agent: *\nAllow: /':fixtureHtml(String(input).endsWith('/register')?'register':String(input).endsWith('/rules')?'rules':'primary'));
