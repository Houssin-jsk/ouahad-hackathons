import {extractDocumentClaims,type Proof} from '../automation/verification.ts';
import {assessPublicationFacts} from '../automation/publication-facts.ts';
import {participationSchema,type Participation} from '../participation.ts';
import type {Assignment,EvidenceDocument} from './contract.ts';
import {publicUrl} from '../discovery/transport.ts';
import {registrationCutoff,type RegistrationCheck} from '../registration-cutoff.ts';
import {elapsed} from '../model.ts';
export const essentialFields=['title','organizer','eventStart','eventEnd','format','registrationStatus','registrationDeadline','applicationUrl'] as const;
export function currentRegistration(f:Record<string,unknown>,now:Date){
 const cutoff=registrationCutoff(typeof f.registrationDeadline==='string'?f.registrationDeadline:null,typeof f.timeZone==='string'?f.timeZone:null,now,f.registrationCheck as RegistrationCheck|undefined,typeof f.applicationUrl==='string'?f.applicationUrl:null);
 if(f.registrationStatus==='closed'||cutoff==='expired'||(f.registrationCheck as RegistrationCheck|undefined)?.status==='closed')return 'closed';
 if(typeof f.eventEnd==='string'&&elapsed(f.eventEnd,typeof f.timeZone==='string'?f.timeZone:null,now))return 'unverified';
 return f.registrationStatus==='open'&&cutoff!=='uncertain'?'open':'unverified';
}
export function permittedLink(primary:string,target:string){try{const u=publicUrl(target,[new URL(primary).origin]);return !u.hash&&!/\.(?:pdf|zip|exe|docx?)(?:$|\?)/i.test(u.pathname)&&u.href.length<=2048;}catch{return false;}}
export function combineParticipation(rows:Participation[]):Participation{
 const audience=[...new Set(rows.map(p=>p.audience).filter((p):p is string=>!!p))],complete=rows.some(p=>p.feeCoverage==='complete'),fees:Participation['fees']=[],conflicts=rows.flatMap(p=>p.conflicts);
 for(const fee of rows.flatMap(p=>p.fees))if(!fees.some(f=>JSON.stringify(f)===JSON.stringify(fee)))fees.push(fee);
 for(const a of fees)for(const b of fees)if(a!==b&&a.phase===b.phase&&a.scope===b.scope&&(a.amount!==b.amount||a.currency!==b.currency||a.unit!==b.unit))conflicts.push('fee_amount_conflict');
 if(fees.some(f=>f.phase==='All rounds'&&f.amount===0)&&fees.some(f=>f.amount>0))conflicts.push('fee_free_vs_paid_conflict');
 if(audience.length>1)conflicts.push('eligibility_audience_conflict');
 const unknown=rows.flatMap(p=>p.unknownMaterial).filter(k=>k==='audience_unverified'?!audience.length:k==='fees_unverified'?!complete:true);
 if(fees.length>8)unknown.push('fees_truncated');if(new Set(rows.flatMap(p=>p.conditions)).size>12)unknown.push('conditions_truncated');
 return participationSchema.parse({audience:audience[0]??null,conditions:[...new Set(rows.flatMap(p=>p.conditions))].slice(0,12),unknownMaterial:[...new Set(unknown)].slice(0,8),conflicts:[...new Set(conflicts)].slice(0,8),fees:fees.slice(0,8),feeCoverage:complete?'complete':rows.some(p=>p.feeCoverage==='entry-only')?'entry-only':'unknown'});
}
// Same deterministic extraction/policy as publication v2. This produces a review
// recommendation, never a publication command or a publication-trusted signature.
export function evaluateDocuments(candidate:Assignment,documents:Proof[],now:Date,duplicate=candidate.knownDuplicate){
 const facts:Record<string,unknown>={},citations:Record<string,{url:string;quote:string}>={},conflicts:string[]=[],participation:Participation[]=[];
 const records=documents.map(extractDocumentClaims);
 for(const doc of documents.slice(1))if(doc.event?.name&&records[0]?.facts.title&&doc.event.name!==records[0].facts.title)conflicts.push('source_conflict_title');
 for(const result of records){conflicts.push(...result.conflicts);for(const [key,value] of Object.entries(result.facts)){
  if(key==='participation'){participation.push(value as Participation);continue;}
  if(key==='title'&&result!==records[0])continue; // A page called “Rules” is not a competing event identity.
  if(value==='unknown'||value===null)continue;
  if(key in facts&&JSON.stringify(facts[key])!==JSON.stringify(value))conflicts.push('source_conflict_'+key);else{facts[key]=value;if(result.citations[key])citations[key]=result.citations[key];}
 }}
 if(participation.length)facts.participation=combineParticipation(participation);
 const application=typeof facts.applicationUrl==='string'?facts.applicationUrl:null;
 const applicationDocument=documents.find(p=>p.url===application);
 if(applicationDocument){const status=records[documents.indexOf(applicationDocument)]!.facts.registrationStatus;facts.registrationCheck={url:applicationDocument.url,checkedAt:applicationDocument.retrievedAt,responseHash:applicationDocument.responseHash,status:status==='open'||status==='closed'?status:'unknown'};}
 const policy=assessPublicationFacts(facts,candidate.category,now),reasons=[...policy.reasons];
 if(!documents.length)reasons.push('primary_evidence_missing');
 if(facts.title&&facts.title!==candidate.title)reasons.push('title_conflict');
 if(!applicationDocument)reasons.push('registration_link_not_retrieved');
 if(application&&!permittedLink(candidate.eventUrl,application))reasons.push('registration_url_unverified');
 if(duplicate)reasons.push('unresolved_duplicate');
 if(conflicts.length)reasons.push('conflicting_primary_evidence');
 const missing=essentialFields.filter(key=>facts[key]===undefined||facts[key]===null||facts[key]==='unknown');
 return {policyVersion:2,outcome:reasons.length?'needs-review' as const:'facts-verified' as const,facts,citations,confirmed:Object.keys(citations),missing,reasons:[...new Set(reasons)],conflicts:[...new Set(conflicts)],duplicate,registration:currentRegistration(facts,now),
  precision:{application:typeof facts.registrationDeadline!=='string'?'unknown':facts.registrationDeadline.includes('T')?'timestamp':'date-only'},
  publication:{allowed:false,blockers:['automatic_publication_disabled','owner_approval_required','runner_evidence_not_publication_attested']},documents:documents.map(d=>({url:d.url,retrievedAt:d.retrievedAt,responseHash:d.responseHash,responseBytes:d.responseBytes}))};
}
export function evaluateBundle(candidate:Assignment,documents:EvidenceDocument[],now:Date,duplicate=candidate.knownDuplicate){
 const proofs=documents.map(({evidenceLinks:_,evidenceLinkIssues:__,...p})=>p),summary=evaluateDocuments(candidate,proofs,now,duplicate),visited=new Set(documents.map(p=>p.url));
 const required=documents.flatMap(p=>[...p.evidenceLinks??[],...p.links??[]]);
 if(required.some(l=>permittedLink(candidate.eventUrl,l.url)&&!visited.has(l.url)))summary.reasons.push('additional_official_evidence_unchecked');
 if(required.some(l=>!permittedLink(candidate.eventUrl,l.url)))summary.reasons.push('unapproved_official_evidence_link');
 summary.reasons=[...new Set([...summary.reasons,...documents.flatMap(d=>d.evidenceLinkIssues??[])])];if(summary.reasons.length)summary.outcome='needs-review';return summary;
}
