import {assessPublicationFacts} from './publication-facts.ts';
import {officialKey,titleKey} from '../catalog-write.ts';
import type {Database} from '../local-d1.ts';
import {elapsed,normalize,type Candidate} from '../model.ts';
import {deskCandidate} from '../discovery/read.ts';
import {extractVerification,trustedProof,type Proof} from './verification.ts';
export type AutomationConfig={publicationAvailable:boolean;notificationLiveAvailable:boolean;verifierSecret?:string};
export type Control={enabled:number;emergency_stop:number;notifications_enabled:number;version:number;max_per_run:number};
export async function automationControl(db:Database){return (await db.prepare('SELECT * FROM automation_control WHERE id=1').first<Control>())!;}
export async function evaluateCandidate(db:Database,id:string,config:AutomationConfig,now=new Date()){
 const c=await deskCandidate(db,id),control=await automationControl(db),reasons:string[]=[],rollout:string[]=[];
 if(!config.publicationAvailable)rollout.push('deployment_off');if(!control.enabled)rollout.push('global_off');if(control.emergency_stop)rollout.push('emergency_stop');
 if(!c)return {candidate:null,control,reasons:['candidate_missing'],rollout,eligible:false,row:null,verification:null};
 const permission=await db.prepare('SELECT enabled,version FROM automation_sources WHERE source=?').bind(c.source).first<{enabled:number;version:number}>();if(!permission?.enabled)rollout.push('source_off');
 const verification=await db.prepare('SELECT v.*,d.proof FROM automation_verifications v LEFT JOIN automation_documents d ON d.id=v.document_id WHERE v.source=? AND v.external_id=? ORDER BY v.id DESC LIMIT 1').bind(c.source,c.external_id).first<{id:number;checked_at:string;proof:string|null;result:string}>();
 let result:ReturnType<typeof extractVerification>|null=null;
 if(!verification?.proof)reasons.push('primary_evidence_missing');else try{const proof=JSON.parse(verification.proof) as Proof;result=extractVerification(c.source,String(c.facts.eventUrl),proof);if(!trustedProof(c.source,c.external_id,proof,config.verifierSecret))reasons.push('untrusted_verifier');if(result.mode!=='live')reasons.push('recorded_evidence');const age=now.getTime()-Date.parse(result.checkedAt);if(age< -120000||age>6*3600000)reasons.push('source_stale');if(result.conflicts.length)reasons.push('conflicting_primary_evidence');}catch{reasons.push('invalid_primary_evidence');}
 if(result){const recent=(await db.prepare('SELECT result,checked_at FROM automation_verifications WHERE source=? AND external_id=? AND id<>? ORDER BY id DESC LIMIT 5').bind(c.source,c.external_id,verification!.id).all<{result:string;checked_at:string}>()).results;for(const previous of recent){const old=JSON.parse(previous.result).facts;if(old&&now.getTime()-Date.parse(previous.checked_at)<6*3600000&&Object.keys(result.facts).some(k=>old[k]!=null&&JSON.stringify(old[k])!==JSON.stringify(result!.facts[k])))reasons.push('conflicting_recent_evidence');}}
 if(c.kind!=='evidence'||c.state!=='pending'||c.stale||c.edition_id)reasons.push('review_or_existing_edition');
 if(c.matches.length)reasons.push('unresolved_duplicate');
 // Pending edits must not hide the identity of the currently approved version.
 const approved=(await db.prepare('SELECT r.snapshot FROM editions e JOIN edition_revisions r ON r.id=e.approved_revision_id ORDER BY e.id LIMIT 501').all<{snapshot:string}>()).results;
 if(approved.length>500||JSON.parse(c.reviewState).evidence.length>500)reasons.push('duplicate_window_exceeded');
 try{if(approved.some(r=>{const old=JSON.parse(r.snapshot);return officialKey(old.eventUrl)===officialKey(String(c.facts.eventUrl))||titleKey(old.title)===titleKey(String(c.facts.title));}))reasons.push('unresolved_duplicate');}catch{reasons.push('invalid_candidate_identity');}
 const f=result?.facts??{};
 if(c.facts.eventEnd&&elapsed(String(c.facts.eventEnd),typeof c.facts.timeZone==='string'?c.facts.timeZone:null,now))reasons.push('event_finished');
 const assessment=assessPublicationFacts(f,String(c.facts.category),now);reasons.push(...assessment.reasons);
 if(f.title&&f.title!==c.facts.title)reasons.push('title_conflict');
 if(f.applicationUrl)try{const proof=JSON.parse(verification!.proof!) as Proof,check=proof.applicationCheck;if(!check||check.url!==new URL(String(f.applicationUrl)).href||now.getTime()-Date.parse(check.checkedAt)>6*3600000||Date.parse(check.checkedAt)-now.getTime()>120000)reasons.push('registration_link_not_retrieved');const u=new URL(String(f.applicationUrl)),p=new URL(String(c.facts.eventUrl));if(u.protocol!=='https:'||u.username||u.password||u.port||u.origin!==p.origin)reasons.push('registration_url_unverified');}catch{reasons.push('registration_url_unverified');}
 // Non-unknown current observations or owner conflict assessments cannot be discarded by a new proof.
 for(const key of ['eventStart','eventEnd','registrationDeadline','registrationStatus','format','city','organizer'])if(c.facts[key]!=null&&c.facts[key]!=='unknown'&&f[key]!=null&&JSON.stringify(c.facts[key])!==JSON.stringify(f[key]))reasons.push('source_conflict_'+key);
 if(Object.values(c.assessments).some(a=>a.state==='conflicting'))reasons.push('owner_conflict');
 let row=null; if(!reasons.length)try{row=normalize({title:String(f.title),organizer:String(f.organizer),eventUrl:String(c.facts.eventUrl),category:c.facts.category as Candidate['category'],format:f.format as Candidate['format'],city:typeof f.city==='string'?f.city:null,countryCode:typeof f.countryCode==='string'?f.countryCode:null,eventStart:String(f.eventStart),eventEnd:String(f.eventEnd),registrationDeadline:String(f.registrationDeadline),submissionDeadline:typeof f.submissionDeadline==='string'?f.submissionDeadline:null,timeZone:typeof f.timeZone==='string'?f.timeZone:null,applicationUrl:String(f.applicationUrl),registrationCheck:f.registrationCheck as Candidate['registrationCheck'],participation:assessment.participation??undefined,registrationStatus:'open',registrationNote:result!.citations.registrationStatus!.quote,moroccoEligibility:{status:c.facts.category==='international-online'?'confirmed':'unknown',...(c.facts.category==='international-online'?{note:result!.citations.eligibility!.quote}:{})},review:{url:result!.url,checkedAt:result!.checkedAt},provenance:{source:c.source,externalId:c.external_id,method:'automatic',url:result!.url,checkedAt:result!.checkedAt}},now.toISOString());}catch{reasons.push('invalid_complete_catalog_fields');}
 return {candidate:c,control,permission,reasons:[...new Set(reasons)],rollout,eligible:!reasons.length,row,verification,result};
}
