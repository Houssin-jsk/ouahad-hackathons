import {participationSchema} from '../participation.ts';
import { createHash,randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Database } from '../local-d1.ts';
import { normalize, type Candidate } from '../model.ts';
import { fromDateControls } from '../private/stage-form.ts';
import { decideRevision,inspectEdition,officialKey,titleKey,proposal } from '../catalog-write.ts';
import { deskCandidate, factStates, type DeskCandidate, type Facts } from './read.ts';
import type { Assessments,FactState } from './contracts.ts';
import {reviewStateSql} from './fence.ts';

export class DeskError extends Error {
 code:string;status:number;field?:string;
 constructor(code:string,status=400,field?:string){super(code);this.code=code;this.status=status;this.field=field;}
}
type Statement=ReturnType<Database['prepare']>;
const sql=(db:Database,text:string,...values:(string|number|null)[])=>db.prepare(text).bind(...values);
const optionalUrl=z.url({protocol:/^https?$/}).nullable();
const state=z.enum(['confirmed','unconfirmed','conflicting']);
export const dateFields=['registrationDeadline','eventStart','eventEnd','submissionDeadline'] as const;
const text=(data:URLSearchParams,key:string)=>data.get(key)?.trim()||'';
export function identityKey(facts:Facts){return createHash('sha256').update(JSON.stringify([officialKey(String(facts.eventUrl)),titleKey(String(facts.title))])).digest('hex');}
export function needsAcknowledgement(c:DeskCandidate){return Boolean(c.approved&&JSON.stringify(c.approved.participation??null)!==JSON.stringify(c.facts.participation??null))||factStates(c).some(f=>f.state==='conflicting'||c.approved&&JSON.stringify(c.approved[f.key]??null)!==JSON.stringify(f.value));}

export function assessedDraft(candidate:DeskCandidate,data:URLSearchParams,now:Date,provenance?:Candidate['provenance']){
 if(data.get('attest')!=='yes')throw new DeskError('attest',400,'attest');
 const evidence=z.url({protocol:/^https?$/}).parse(text(data,'evidenceUrl'));
 const zone=text(data,'timeZone');if(zone)try{new Intl.DateTimeFormat('en',{timeZone:zone});}catch{throw new DeskError('zone',400,'timeZone');}
 const assessments:Assessments={},dates:Record<string,string|null>={};
 for(const key of dateFields){
  const checked=state.parse(data.get(key+'State')??'unconfirmed');
  let value:string|null;
  try{value=fromDateControls(text(data,key+'Date'),text(data,key+'Time'),zone,text(data,key+'Occurrence'));}
  catch{throw new DeskError('date',400,key+'Date');}
  if(checked==='confirmed'&&!value)throw new DeskError('date',400,key+'Date');
  assessments[key]={value,state:value?checked:'unconfirmed',evidenceUrl:evidence};dates[key]=checked==='confirmed'?value:null;
 }
 if(Object.values(assessments).some(a=>a.state==='conflicting'))throw new DeskError('resolveConflicts');
 const nullable=(key:string)=>text(data,key)||null;
 const eligibility=z.enum(['unknown','confirmed','excluded']).parse(data.get('eligibility')??'unknown');
 const registration=z.enum(['unknown','open','closed']).parse(data.get('registrationStatus')??'unknown');
 const participation=participationSchema.safeParse(candidate.facts.participation);
 const input:Candidate={
  ...participation.success?{participation:participation.data}:{},
  title:String(candidate.facts.title??''),eventUrl:z.url({protocol:/^https?$/}).parse(String(candidate.facts.eventUrl??'')),
  category:z.enum(['morocco','international-online']).parse(data.get('category')),
  format:z.enum(['unknown','online','in-person','hybrid']).parse(data.get('format')),
  organizer:nullable('organizer')??undefined,city:nullable('city'),countryCode:nullable('countryCode'),
  applicationUrl:optionalUrl.parse(nullable('applicationUrl')),rulesUrl:optionalUrl.parse(nullable('rulesUrl')),
  registrationStatus:registration,registrationNote:nullable('registrationNote'),
  moroccoEligibility:{status:eligibility,...(nullable('eligibilityNote')?{note:text(data,'eligibilityNote')}:{})},
  timeZone:zone||null,registrationDeadline:dates.registrationDeadline,eventStart:dates.eventStart,eventEnd:dates.eventEnd,
  submissionDeadline:dates.submissionDeadline,
  review:{url:evidence,checkedAt:now.toISOString()},
  provenance:provenance??{source:candidate.source,externalId:candidate.external_id,method:'automatic',url:candidate.source_url,checkedAt:candidate.checked_at},
 };
 if(input.category==='morocco'&&input.countryCode!=='MA')throw new DeskError('country',400,'countryCode');
 // Existing normalization validates known status evidence, eligibility evidence, zones and separate date windows.
 const row=normalize(input,now.toISOString());
 for(const key of ['title','organizer','eventUrl','category','format','countryCode','city','applicationUrl','rulesUrl','timeZone','registrationStatus','moroccoEligibility']){
  const value=(row as unknown as Facts)[key];assessments[key]={value:value??null,state:value===null||value===undefined||value==='unknown'||key==='moroccoEligibility'&&eligibility==='unknown'?'unconfirmed':'confirmed',evidenceUrl:evidence};
 }
 return {row,assessments};
}
function reviewStatements(db:Database,c:DeskCandidate,actor:string,action:string,version:number,note:string,now:Date,assessment:Assessments={},duplicate:string|null=null){
 const guard=randomUUID(),stamp=now.toISOString();
 return {guard,statements:[
  sql(db,`INSERT INTO discovery_guards(id,valid) VALUES(?,COALESCE((SELECT version FROM discovery_reviews WHERE candidate_id=?),0)=?)`,guard,c.candidate_id,version),
  sql(db,`INSERT INTO discovery_guards(id,valid) VALUES(?,(${reviewStateSql})=?)`,guard+'-state',c.reviewState),
  sql(db,`INSERT INTO discovery_reviews(candidate_id,state,version,assessment,duplicate_of,actor_user_id,occurred_at,note)
   VALUES(?,?,1,?,?,?,?,?) ON CONFLICT(candidate_id) DO UPDATE SET state=excluded.state,version=discovery_reviews.version+1,
    assessment=excluded.assessment,duplicate_of=excluded.duplicate_of,actor_user_id=excluded.actor_user_id,occurred_at=excluded.occurred_at,note=excluded.note`,
  c.candidate_id,action,JSON.stringify(assessment),duplicate,actor,stamp,note),
 ]};
}
function audit(db:Database,id:string,actor:string,action:string,note:string,now:Date,details:object={}){
 return sql(db,'INSERT INTO discovery_actions(candidate_id,actor_user_id,action,occurred_at,note,details) VALUES(?,?,?,?,?,?)',id,actor,action,now.toISOString(),note,JSON.stringify(details));
}
async function guarded(db:Database,statements:Statement[]){
 try{return await db.batch(statements);}catch(error){
  if(error instanceof Error&&/CHECK constraint failed|discovery_claims/.test(error.message))throw new DeskError('stale',409);
  throw error;
 }
}
export async function reviewCandidate(db:Database,id:string,actor:string,action:'approve'|'reject'|'defer'|'duplicate',data:URLSearchParams,now=new Date()){
 const candidate=await deskCandidate(db,id);if(!candidate)throw new DeskError('notFound',404);
 if(!data.has('version'))throw new DeskError('invalid');
 const version=Number(data.get('version'));if(!Number.isSafeInteger(version)||version<0||version!==candidate.version)throw new DeskError('stale',409);
 if(candidate.stale)throw new DeskError('stale',409);
 if(data.get('reviewTag')!==candidate.reviewTag)throw new DeskError('stale',409);
 if(candidate.kind==='evidence'&&candidate.state==='approved')throw new DeskError('stale',409);
 const note=text(data,'note');if(!note||note.length>2000)throw new DeskError('note',400,'note');
 if(candidate.kind==='revision'){
  if(candidate.base_state!=='pending')throw new DeskError('stale',409);
  if(action==='duplicate')throw new DeskError('invalid');
  if(action==='defer'){
   const change=reviewStatements(db,candidate,actor,'deferred',version,note,now);
   await guarded(db,[...change.statements,audit(db,id,actor,'defer',note,now),sql(db,'DELETE FROM discovery_guards WHERE id IN (?,?)',change.guard,change.guard+'-state')]);return id;
  }
  const key=identityKey(candidate.facts),guard=randomUUID();
  if(action==='approve'&&needsAcknowledgement(candidate)&&data.get('acknowledgeConflicts')!=='yes')throw new DeskError('resolveConflicts',400,'acknowledgeConflicts');
  if(action==='approve'&&candidate.matches.some(m=>!m.candidate&&m.reason==='same-official-url'&&titleKey(m.title)===titleKey(String(candidate.facts.title)))){
   const published=await Promise.all(candidate.matches.filter(m=>!m.candidate&&m.reason==='same-official-url'&&titleKey(m.title)===titleKey(String(candidate.facts.title))).map(m=>inspectEdition(db,m.id)));
   if(published.some(e=>e.publicationState==='published'))throw new DeskError('duplicate',409);
  }
  if(action==='approve'&&candidate.matches.some(m=>!m.candidate)&&data.get('distinct')!=='yes')throw new DeskError('duplicate',400,'distinct');
  const before:Statement[]=[sql(db,`INSERT INTO discovery_guards(id,valid) VALUES(?,
   COALESCE((SELECT version FROM discovery_reviews WHERE candidate_id=?),0)=? AND EXISTS(
    SELECT 1 FROM editions e JOIN edition_revisions r ON r.id=e.pending_revision_id
    WHERE e.id=? AND e.pending_revision_id=? AND r.review_state='pending'))`,guard,id,version,candidate.edition_id,candidate.revision_id),
    sql(db,`INSERT INTO discovery_guards(id,valid) VALUES(?,(${reviewStateSql})=?)`,guard+'-state',candidate.reviewState)];
  if(action==='approve')before.push(sql(db,`INSERT INTO discovery_guards(id,valid) VALUES(?,NOT EXISTS(SELECT 1 FROM discovery_claims WHERE identity_key=? AND edition_id<>?))`,guard+'-identity',key,candidate.edition_id));
  const after:Statement[]=[sql(db,`INSERT INTO discovery_actions(candidate_id,actor_user_id,action,occurred_at,note,details)
   SELECT ?,?,?,?,?,? WHERE changes()=1`,id,actor,action==='approve'?'publish':'reject',now.toISOString(),note,JSON.stringify({editionId:candidate.edition_id,revisionId:candidate.revision_id}))];
  if(action==='approve')after.push(sql(db,'INSERT OR IGNORE INTO discovery_claims(identity_key,edition_id) VALUES(?,?)',key,candidate.edition_id));
  after.push(sql(db,'DELETE FROM discovery_guards WHERE id IN (?,?,?)',guard,guard+'-identity',guard+'-state'));
  try{await decideRevision(db,action==='approve'?'publish':'reject',candidate.edition_id!,candidate.revision_id!,note,now,{actorUserId:actor,before,after});}
  catch(error){if(error instanceof Error&&/CHECK constraint failed|discovery_claims|No matching pending revision/.test(error.message))throw new DeskError('stale',409);throw error;}return id;
 }
 if(action==='duplicate'){
  const target=text(data,'duplicateOf');if(!candidate.matches.some(m=>!m.candidate&&m.id===target))throw new DeskError('duplicate',400,'duplicateOf');
  const change=reviewStatements(db,candidate,actor,'duplicate',version,note,now,{},target);
  await guarded(db,[...change.statements,audit(db,id,actor,'duplicate',note,now,{editionId:target}),sql(db,'DELETE FROM discovery_guards WHERE id IN (?,?)',change.guard,change.guard+'-state')]);return id;
 }
 if(action!=='approve'){
  const change=reviewStatements(db,candidate,actor,action==='reject'?'rejected':'deferred',version,note,now);
  await guarded(db,[...change.statements,audit(db,id,actor,action,note,now),sql(db,'DELETE FROM discovery_guards WHERE id IN (?,?)',change.guard,change.guard+'-state')]);return id;
 }
 if(candidate.matches.some(m=>!m.candidate&&m.reason==='same-official-url'&&titleKey(m.title)===titleKey(String(candidate.facts.title))))throw new DeskError('duplicate',409);
 if(candidate.matches.some(m=>!m.candidate)&&data.get('distinct')!=='yes')throw new DeskError('duplicate',400,'distinct');
 const target=candidate.edition_id?await inspectEdition(db,candidate.edition_id):null;
 if((target?.pending??target?.approved)?.facts.stages?.length)throw new DeskError('stageReviewRequired');
 const provenance=target?(target.pending??target.approved)?.facts.provenance:undefined;
 const {row,assessments}=assessedDraft(candidate,data,now,provenance);
 const key=identityKey(row as unknown as Facts),change=reviewStatements(db,candidate,actor,'approved',version,note,now,assessments);
 await guarded(db,[
  ...change.statements,
  sql(db,`INSERT INTO discovery_guards(id,valid) VALUES(?,NOT EXISTS(SELECT 1 FROM discovery_claims WHERE identity_key=? AND edition_id<>?))`,change.guard+'-identity',key,row.id),
  ...proposal(db,row,now.toISOString(),false,null),
  sql(db,'INSERT OR IGNORE INTO discovery_claims(identity_key,edition_id) VALUES(?,?)',key,row.id),
  sql(db,'UPDATE source_evidence SET edition_id=? WHERE source=? AND external_id=?',row.id,candidate.source,candidate.external_id),
  audit(db,id,actor,'draft',note,now,{editionId:row.id,evidenceId:candidate.evidence_id,assessment:assessments}),
  sql(db,'DELETE FROM discovery_guards WHERE id IN (?,?,?)',change.guard,change.guard+'-identity',change.guard+'-state'),
 ]);
 const edition=await inspectEdition(db,row.id);return edition.pendingId?'r-'+edition.pendingId:id;
}
