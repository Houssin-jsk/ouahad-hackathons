import {publicationPolicyVersion} from './publication-facts.ts';
import {registrationCutoff} from '../registration-cutoff.ts';
import registry from '../../data/discovery-registry.json' with {type:'json'};
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {Database} from '../local-d1.ts';
import {proposal,decisionStatements} from '../catalog-write.ts';
import {deskInbox} from '../discovery/read.ts';
import {reviewStateSql} from '../discovery/fence.ts';
import {identityKey} from '../discovery/review.ts';
import {hash} from './verification.ts';
import {evaluateCandidate,type AutomationConfig,automationControl} from './policy.ts';
import {elapsed} from '../model.ts';
export async function saveAutomationSettings(db:Database,actor:string,input:unknown,now=new Date()){
 const s=z.strictObject({version:z.number().int().min(1),enabled:z.boolean(),emergencyStop:z.boolean(),notifications:z.boolean(),maxPerRun:z.number().int().min(1).max(3),source:z.string().regex(/^[a-z][a-z0-9-]{0,79}$/).optional(),sourceEnabled:z.boolean().optional()}).parse(input),stamp=now.toISOString();
 if(s.source&&!registry.some(r=>r.id===s.source&&r.enabled&&r.state==='approved'))throw new Error('Unaudited source permission');
 const guard=randomUUID();
 await db.batch([db.prepare('INSERT INTO automation_guards VALUES(?,(SELECT version FROM automation_control WHERE id=1)=?)').bind(guard,s.version),db.prepare('UPDATE automation_control SET enabled=?,emergency_stop=?,notifications_enabled=?,max_per_run=?,version=version+1,updated_by=?,updated_at=? WHERE id=1').bind(Number(s.enabled),Number(s.emergencyStop),Number(s.notifications),s.maxPerRun,actor,stamp),...s.source?[db.prepare('INSERT INTO automation_sources(source,enabled,updated_by,updated_at) VALUES(?,?,?,?) ON CONFLICT(source) DO UPDATE SET enabled=excluded.enabled,version=automation_sources.version+1,updated_by=excluded.updated_by,updated_at=excluded.updated_at').bind(s.source,Number(s.sourceEnabled??false),actor,stamp)]:[],db.prepare('INSERT INTO automation_settings_audit(actor_user_id,occurred_at,settings) VALUES(?,?,?)').bind(actor,stamp,JSON.stringify(s)),db.prepare('DELETE FROM automation_guards WHERE id=?').bind(guard)]);
}
export async function runAutomation(db:Database,actor:string,config:AutomationConfig,{now=new Date(),runId=randomUUID(),dryRun=true,ids,beforeCommit}:{now?:Date;runId?:string;dryRun?:boolean;ids?:string[];beforeCommit?:()=>Promise<void>}={}){
 if(!/^[\w-]{1,100}$/.test(runId))throw new Error('Invalid run identity');const stamp=now.toISOString(),lease=randomUUID(),wallStarted=Date.now();
 const lock=await db.prepare('UPDATE automation_control SET lease=?,lease_until=? WHERE id=1 AND(lease_until IS NULL OR lease_until<=?)').bind(lease,new Date(now.getTime()+60000).toISOString(),stamp).run();if(lock.meta.changes!==1)return {state:'busy',runId,decisions:[]};
 try{
  await db.prepare("INSERT OR IGNORE INTO automation_runs(id,actor_user_id,started_at,state) VALUES(?,?,?,'running')").bind(runId,actor,stamp).run();
  const run=await db.prepare('SELECT * FROM automation_runs WHERE id=?').bind(runId).first<{actor_user_id:string;state:string;published_count:number}>();if(run?.actor_user_id!==actor)throw new Error('Run identity collision');if(run.state==='completed')return {state:'replayed',runId,decisions:[]};
  const selected=ids??(await deskInbox(db)).rows.filter(c=>c.kind==='evidence').slice(0,1).map(c=>c.candidate_id);if(selected.length>1)throw new Error('One candidate per bounded invocation');const decisions=[];
  for(const id of selected){const decisionId=hash(runId+'\n'+id),prior=await db.prepare('SELECT outcome,reasons FROM automation_decisions WHERE id=?').bind(decisionId).first();if(prior){decisions.push(prior);continue;}
   const e=await evaluateCandidate(db,id,config,now),reasons=[...e.reasons,...e.rollout];if(dryRun)reasons.push('dry_run');const count=await db.prepare('SELECT published_count FROM automation_runs WHERE id=?').bind(runId).first<number>('published_count');if((count??3)>=e.control.max_per_run)reasons.push('run_limit');
   const outcome=reasons.length?'deferred':'published',insert=db.prepare('INSERT INTO automation_decisions VALUES(?,?,?,?,?,?,?,?)').bind(decisionId,runId,id,e.verification?.id??null,publicationPolicyVersion,outcome,JSON.stringify(reasons),stamp);
   if(reasons.length||!e.row||!e.candidate){await insert.run();decisions.push({id,outcome:'deferred',reasons,eligible:e.eligible});continue;}
   const c=e.candidate,row=e.row,revision=randomUUID(),guard=randomUUID(),key=identityKey(row as unknown as Record<string,unknown>),note='Automatic deterministic policy v'+publicationPolicyVersion+'; settings v'+e.control.version+'; verification '+e.verification!.id;
   await beforeCommit?.();
   const commitTime=new Date(now.getTime()+Date.now()-wallStarted);
   if(commitTime.getTime()-now.getTime()>=60000||['expired','uncertain'].includes(registrationCutoff(row.registrationDeadline,row.timeZone,commitTime,row.registrationCheck,row.applicationUrl))||elapsed(row.eventEnd,row.timeZone,commitTime)||commitTime.getTime()-Date.parse(e.result!.checkedAt)>6*3600000){await db.prepare("INSERT OR IGNORE INTO automation_decisions VALUES(?,?,?,?,?,?,'[\"expired_before_commit\"]',?)").bind(decisionId,runId,id,e.verification!.id,publicationPolicyVersion,'deferred',commitTime.toISOString()).run();decisions.push({id,outcome:'deferred',reasons:['expired_before_commit']});continue;}
   try{await db.batch([
    db.prepare(`INSERT INTO automation_guards VALUES(?,EXISTS(SELECT 1 FROM automation_control a JOIN automation_sources s ON s.source=? WHERE a.id=1 AND a.version=? AND a.enabled=1 AND a.emergency_stop=0 AND a.lease=? AND a.lease_until>? AND s.enabled=1 AND s.version=?) AND (${reviewStateSql})=? AND (SELECT max(id) FROM automation_verifications WHERE source=? AND external_id=?)=? AND (SELECT published_count FROM automation_runs WHERE id=?)<(SELECT max_per_run FROM automation_control WHERE id=1))`).bind(guard,c.source,e.control.version,lease,commitTime.toISOString(),e.permission!.version,c.reviewState,c.source,c.external_id,e.verification!.id,runId),
    insert,...proposal(db,row,stamp,false,null,revision),
    db.prepare('INSERT INTO discovery_claims VALUES(?,?)').bind(key,row.id),
    db.prepare('INSERT INTO automation_publications VALUES(?,?,?,?,?)').bind(row.id,revision,id,decisionId,stamp),
    ...decisionStatements(db,'publish',row.id,revision,note,now,{actorUserId:actor}),
    db.prepare("INSERT INTO discovery_reviews(candidate_id,state,version,assessment,actor_user_id,occurred_at,note) VALUES(?,'approved',1,'{}',?,?,?) ON CONFLICT(candidate_id) DO UPDATE SET state='approved',version=discovery_reviews.version+1,actor_user_id=excluded.actor_user_id,occurred_at=excluded.occurred_at,note=excluded.note").bind(id,actor,stamp,note),
    db.prepare("INSERT INTO discovery_actions(candidate_id,actor_user_id,action,occurred_at,note,details) VALUES(?,?,'publish',?,?,?)").bind(id,actor,stamp,note,JSON.stringify({mode:'automatic',decisionId,verificationId:e.verification!.id})),
    db.prepare('UPDATE source_evidence SET edition_id=? WHERE source=? AND external_id=?').bind(row.id,c.source,c.external_id),
    db.prepare('UPDATE automation_runs SET published_count=published_count+1 WHERE id=?').bind(runId),db.prepare('DELETE FROM automation_guards WHERE id=?').bind(guard),
   ]);decisions.push({id,outcome:'published',editionId:row.id,reasons:[]});}
   catch{await db.prepare("INSERT OR IGNORE INTO automation_decisions VALUES(?,?,?,?,?,?,'[\"concurrent_or_stale_state\"]',?)").bind(decisionId,runId,id,e.verification!.id,publicationPolicyVersion,'deferred',stamp).run();decisions.push({id,outcome:'deferred',reasons:['concurrent_or_stale_state']});}
  }
  await db.prepare("UPDATE automation_runs SET state='completed',finished_at=? WHERE id=?").bind(stamp,runId).run();return {state:'completed',runId,decisions};
 }finally{await db.prepare('UPDATE automation_control SET lease=NULL,lease_until=NULL WHERE id=1 AND lease=?').bind(lease).run();}
}
