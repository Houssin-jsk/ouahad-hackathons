import type { Database } from '../local-d1.ts';
import { editionMatchIndex,officialKey,titleKey } from '../catalog-write.ts';
import { discoverySources } from '../discovery-config.ts';
import { syncStatus } from '../sync.ts';
import type { Assessments, FactState } from './contracts.ts';
import {reviewState,reviewTag} from './fence.ts';

export type Facts = Record<string,unknown>;
export const factKeys=['title','organizer','eventUrl','category','format','countryCode','city','applicationUrl','rulesUrl',
  'registrationStatus','registrationDeadline','eventStart','eventEnd','submissionDeadline','timeZone','moroccoEligibility'] as const;
export type DeskRow={candidate_id:string;kind:'evidence'|'revision';evidence_id:number|null;source:string;external_id:string;
 source_url:string;checked_at:string;discovered_at:string;payload:string;edition_id:string|null;revision_id:string|null;
 base_state:string;publication_state:string|null;state:string;version:number;assessment:string};
const selection=`SELECT i.*, CASE WHEN i.base_state='pending' THEN COALESCE(d.state,'pending') ELSE i.base_state END AS state,
 COALESCE(d.version,0) AS version,COALESCE(d.assessment,'{}') AS assessment FROM discovery_inbox i
 LEFT JOIN discovery_reviews d ON d.candidate_id=i.candidate_id`;
export async function deskInbox(db:Database,state='awaiting',page=1){
 const where=state==='all'?'1':state==='awaiting'?"state IN ('pending','deferred')":'state=?';
 const values=state==='all'||state==='awaiting'?[]:[state];
 const total=await db.prepare(`SELECT count(*) AS n FROM (${selection}) WHERE ${where}`).bind(...values).first<number>('n')??0;
 const rows=(await db.prepare(`SELECT * FROM (${selection}) WHERE ${where} ORDER BY discovered_at DESC,candidate_id LIMIT 25 OFFSET ?`)
  .bind(...values,(page-1)*25).all<DeskRow>()).results;
 const matcher=await deskMatchIndex(db);
 return {total,page,rows:await Promise.all(rows.map(async row=>({...row,facts:JSON.parse(row.payload) as Facts,
  matches:matcher(JSON.parse(row.payload) as Facts,row.edition_id,{source:row.source,externalId:row.external_id})})))};
}
export type DeskMatch={id:string;title:string;reason:string;candidate?:boolean};
async function deskMatchIndex(db:Database){
 const catalog=await editionMatchIndex(db);
 const nearby=(await db.prepare(`SELECT 'e-'||v.id AS id,s.source,s.external_id,s.observation FROM source_evidence s
   JOIN discovery_evidence v ON v.source=s.source AND v.external_id=s.external_id AND v.source_url=s.source_url AND v.observation=s.observation
   LEFT JOIN discovery_reviews d ON d.candidate_id='e-'||v.id WHERE s.edition_id IS NULL AND COALESCE(d.state,'pending') NOT IN ('rejected','duplicate')
   ORDER BY v.id DESC LIMIT 500`).all<{id:string;source:string;external_id:string;observation:string}>()).results;
 return (facts:Facts,ownId:string|null,identity?:{source:string;externalId:string}):DeskMatch[]=>{
  if(typeof facts.title!=='string'||typeof facts.eventUrl!=='string')return [];
  try{const url=new URL(facts.eventUrl);if(!['http:','https:'].includes(url.protocol))return [];}catch{return [];}
  const known=catalog(facts.title,facts.eventUrl).filter(m=>m.id!==ownId);
  return [...known,...nearby.flatMap(row=>{
   if(row.source===identity?.source&&row.external_id===identity.externalId)return [];
   const other=JSON.parse(row.observation) as Facts;if(typeof other.title!=='string'||typeof other.eventUrl!=='string')return [];
   let same=false;try{same=officialKey(other.eventUrl)===officialKey(facts.eventUrl as string);}catch{/* Malformed raw evidence is retained for review, not allowed to break other candidates. */}
   return same||titleKey(other.title)===titleKey(facts.title as string)?[{id:row.id,title:other.title,reason:same?'same-official-url':'same-title-needs-evidence',candidate:true}]:[];
  })];
 };
}
export async function matches(db:Database,facts:Facts,ownId:string|null,identity?:{source:string;externalId:string}){
 return (await deskMatchIndex(db))(facts,ownId,identity);
}
export async function deskCandidate(db:Database,id:string){
 const token=await reviewState(db);
 let row=await db.prepare(`${selection} WHERE i.candidate_id=?`).bind(id).first<DeskRow>();
 if(!row&&/^e-\d+$/.test(id)){
  row=await db.prepare(`SELECT 'e-'||v.id AS candidate_id,'evidence' AS kind,v.id AS evidence_id,v.source,v.external_id,
   v.source_url,COALESCE(s.checked_at,v.first_seen_at) AS checked_at,v.first_seen_at AS discovered_at,
   v.observation AS payload,s.edition_id,NULL AS revision_id,'pending' AS base_state,e.publication_state,
   COALESCE(d.state,'pending') AS state,COALESCE(d.version,0) AS version,COALESCE(d.assessment,'{}') AS assessment
   FROM discovery_evidence v LEFT JOIN source_evidence s ON s.source=v.source AND s.external_id=v.external_id
   LEFT JOIN editions e ON e.id=s.edition_id LEFT JOIN discovery_reviews d ON d.candidate_id='e-'||v.id WHERE v.id=?`)
   .bind(Number(id.slice(2))).first<DeskRow>();
 }
 if(!row)return null;
 const facts=JSON.parse(row.payload) as Facts;
 const approved=row.edition_id?await db.prepare(`SELECT r.snapshot FROM editions e JOIN edition_revisions r ON r.id=e.approved_revision_id WHERE e.id=?`)
  .bind(row.edition_id).first<string>('snapshot'):null;
 const evidence=(await db.prepare(`SELECT id,source,external_id,source_url,first_seen_at,observation,
   EXISTS(SELECT 1 FROM source_evidence s WHERE s.source=discovery_evidence.source AND s.external_id=discovery_evidence.external_id
    AND s.source_url=discovery_evidence.source_url AND s.observation=discovery_evidence.observation) AS current
   FROM discovery_evidence
  WHERE (source=? AND external_id=?) OR EXISTS (SELECT 1 FROM source_evidence s WHERE s.edition_id=?
   AND s.source=discovery_evidence.source AND s.external_id=discovery_evidence.external_id) ORDER BY current DESC,id DESC LIMIT 40`)
  .bind(row.source,row.external_id,row.edition_id).all<{id:number;source:string;external_id:string;source_url:string;first_seen_at:string;observation:string;current:number}>()).results;
 const current=row.evidence_id?await db.prepare(`SELECT v.id FROM source_evidence s JOIN discovery_evidence v ON v.source=s.source
  AND v.external_id=s.external_id AND v.source_url=s.source_url AND v.observation=s.observation WHERE s.source=? AND s.external_id=?`)
  .bind(row.source,row.external_id).first<number>('id'):null;
 const history=(await db.prepare(`SELECT action,actor_user_id,occurred_at,note,details FROM discovery_actions WHERE candidate_id=? ORDER BY id DESC LIMIT 40`).bind(id).all<{action:string;actor_user_id:string;occurred_at:string;note:string;details:string}>()).results;
 const publication=(await db.prepare(`SELECT action,actor_user_id,occurred_at,note FROM owner_actions WHERE edition_id=? ORDER BY id DESC LIMIT 40`).bind(row.edition_id).all<{action:string;actor_user_id:string|null;occurred_at:string;note:string|null}>()).results;
 return {...row,reviewState:token,reviewTag:reviewTag(token),facts,approved:approved?JSON.parse(approved) as Facts:null,evidence,history,publication,
  assessments:JSON.parse(row.assessment) as Assessments,matches:await matches(db,facts,row.edition_id,{source:row.source,externalId:row.external_id}),stale:current!==null&&current!==row.evidence_id};
}
export type DeskCandidate=NonNullable<Awaited<ReturnType<typeof deskCandidate>>>;
export function factStates(candidate:DeskCandidate){
 // Raw source metadata cannot attest to itself; only normalized revisions or exact
 // owner assessments establish confirmation in this workspace.
 const reviewed=candidate.kind==='revision'&&Boolean(candidate.facts.review);
 const observations=candidate.evidence.filter(e=>e.current).map(e=>JSON.parse(e.observation) as Facts);
 return factKeys.map(key=>{
  const value=candidate.facts[key]??null,assessment=candidate.assessments[key];
  let state:FactState=value===null||value===''||value==='unknown'||key==='moroccoEligibility'&&(value as {status?:string})?.status==='unknown'?'unconfirmed':reviewed?'confirmed':'unconfirmed';
  const other=key==='moroccoEligibility'?((candidate.approved?.[key] as {status?:string})?.status==='unknown'?undefined:candidate.approved?.[key]):candidate.approved?.[key];
  const conflict=other!==undefined&&value!==null&&value!=='unknown'&&!(key==='moroccoEligibility'&&(value as {status?:string})?.status==='unknown')&&JSON.stringify(other)!==JSON.stringify(value)
    ||candidate.kind==='revision'&&value!=null&&value!=='unknown'&&!(key==='moroccoEligibility'&&(value as {status?:string})?.status==='unknown')&&observations.some(o=>o[key]!=null&&o[key]!=='unknown'
      &&!(key==='moroccoEligibility'&&(o[key] as {status?:string}).status==='unknown')&&JSON.stringify(o[key])!==JSON.stringify(value));
  if(conflict)state='conflicting';
  // A review assessment applies only to that exact value. Never transfer confirmation
  // from an owner's correction to the different original value, or mask a conflict.
  if(assessment&&!conflict&&JSON.stringify(assessment.value??null)===JSON.stringify(value))state=assessment.state;
  return {key,value,state,reviewedValue:other??null,evidenceUrl:assessment?.evidenceUrl??(candidate.facts.review as {url?:string}|undefined)?.url??null};
 });
}
export async function deskOverview(db:Database,now=new Date()){
 const status=await syncStatus(db,now);
 const counts=(await db.prepare(`SELECT state,count(*) AS n FROM (${selection}) GROUP BY state`).all<{state:string;n:number}>()).results;
 const summary=Object.fromEntries(counts.map(row=>[row.state,row.n]));
 const last=status.recentRuns[0];
 const latest=last?(await db.prepare('SELECT sum(new_candidates+new_drafts) AS n FROM sync_source_runs WHERE job_id=?').bind(last.id).first<number>('n')??0):0;
 return {status,summary,latest,active:discoverySources.filter(s=>s.enabled).length,
  failed:status.sources.filter(s=>['failed','abandoned'].includes(s.latest?.outcome??'')).length};
}
