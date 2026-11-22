import { randomUUID } from 'node:crypto';
import type { Database } from '../local-d1.ts';
import { runDailySync,leaseMs } from '../sync.ts';
import reviewData from '../../data/source-reviews.json' with {type:'json'};
import { parseReviews } from '../review-policy.ts';
import type { DiscoveryDeskConfig } from './config.ts';
import { DeskError } from './review.ts';

export const manualCooldownMs=15*60_000;
type Command={id:string;actor_user_id:string;started_at:string;finished_at:string|null;state:string;run_id:string;error:string|null};
export async function runFromDesk(db:Database,config:DiscoveryDeskConfig,actor:string,commandId:string,clock=()=>new Date()){
 if(!config.manualRuns)throw new DeskError('runUnavailable',409);
 if(!/^[a-f0-9-]{36}$/.test(commandId))throw new DeskError('invalid');
 const existing=await db.prepare('SELECT * FROM discovery_commands WHERE id=?').bind(commandId).first<Command>();
 if(existing){if(existing.actor_user_id!==actor)throw new DeskError('forbidden',403);return existing;}
 const now=clock(),stamp=now.toISOString(),runId='desk:'+commandId,token=randomUUID();
 const [claim]=await db.batch([
  db.prepare(`UPDATE discovery_manual_gate SET token=?,last_started_at=?,lease_until=? WHERE id=1
   AND (lease_until IS NULL OR lease_until<=?) AND (last_started_at IS NULL OR last_started_at<=?)
   AND NOT EXISTS(SELECT 1 FROM discovery_commands WHERE id=?)`)
   .bind(token,stamp,new Date(now.getTime()+leaseMs).toISOString(),stamp,new Date(now.getTime()-manualCooldownMs).toISOString(),commandId),
  db.prepare(`INSERT INTO discovery_commands(id,actor_user_id,started_at,state,run_id)
   SELECT ?,?,?,'running',? WHERE changes()=1`).bind(commandId,actor,stamp,runId),
  db.prepare(`INSERT INTO discovery_actions(actor_user_id,action,occurred_at,note,details)
   SELECT ?,'run-start',?,'Owner requested discovery',? WHERE changes()=1`).bind(actor,stamp,JSON.stringify({runId,replay:Boolean(config.replay)})),
 ]);
 if(claim?.meta.changes!==1){const replay=await db.prepare('SELECT * FROM discovery_commands WHERE id=? AND actor_user_id=?').bind(commandId,actor).first<Command>();if(replay)return replay;throw new DeskError('cooldown',429);}
 let error:string|null=null;
 try{
  // Exactly the existing pipeline: fixed adapters, per-source leases, 3 bounded retries and review-only writes.
  await runDailySync(db,{reviews:parseReviews(reviewData),runId,trigger:'manual',clock,...(config.sources?{sources:await config.sources()}:{} )});
 }catch{error='Discovery could not finish; inspect the recorded source runs before retrying.';}
 const finished=clock().toISOString();
 await db.batch([
  db.prepare('UPDATE discovery_commands SET state=?,finished_at=?,error=? WHERE id=?').bind(error?'failed':'completed',finished,error,commandId),
  db.prepare('UPDATE discovery_manual_gate SET lease_until=? WHERE id=1 AND token=?').bind(finished,token),
  db.prepare(`INSERT INTO discovery_actions(actor_user_id,action,occurred_at,note,details) VALUES(?,'run-finish',?,?,?)`)
   .bind(actor,finished,error??'Discovery finished; source outcomes are recorded independently',JSON.stringify({runId,state:error?'failed':'completed'})),
 ]);
 return (await db.prepare('SELECT * FROM discovery_commands WHERE id=?').bind(commandId).first<Command>())!;
}
export async function manualAvailability(db:Database,now:Date){
 const gate=await db.prepare('SELECT last_started_at,lease_until FROM discovery_manual_gate WHERE id=1').first<{last_started_at:string|null;lease_until:string|null}>();
 const next=Math.max(gate?.last_started_at?Date.parse(gate.last_started_at)+manualCooldownMs:0,gate?.lease_until?Date.parse(gate.lease_until):0);
 return {available:now.getTime()>=next,next:next?new Date(next).toISOString():null};
}
