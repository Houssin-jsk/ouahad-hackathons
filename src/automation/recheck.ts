import type {Database} from '../local-d1.ts';
export type Recheck={candidate_id:string;requested_at:string;token:string};
// A crashed local verifier's claims expire. A newer owner request always wins.
export async function claimRechecks(db:Database,now=new Date()):Promise<Recheck[]>{
 await db.prepare("UPDATE automation_rechecks SET state='pending' WHERE state LIKE 'processing:%' AND substr(state,12)<=?").bind(now.toISOString()).run();
 const pending=(await db.prepare("SELECT candidate_id,requested_at FROM automation_rechecks WHERE state='pending' ORDER BY requested_at LIMIT 2").all<Omit<Recheck,'token'>>()).results,claims:Recheck[]=[];
 for(const row of pending){const token='processing:'+new Date(now.getTime()+300000).toISOString(),claimed=await db.prepare("UPDATE automation_rechecks SET state=? WHERE candidate_id=? AND requested_at=? AND state='pending'").bind(token,row.candidate_id,row.requested_at).run();if(claimed.meta.changes===1)claims.push({...row,token});}
 return claims;
}
export async function finishRecheck(db:Database,row:Recheck,success:boolean){return db.prepare('UPDATE automation_rechecks SET state=? WHERE candidate_id=? AND requested_at=? AND state=?').bind(success?'completed':'failed',row.candidate_id,row.requested_at,row.token).run();}
