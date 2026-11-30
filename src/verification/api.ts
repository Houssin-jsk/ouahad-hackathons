import {randomUUID,timingSafeEqual} from 'node:crypto';
import {ZodError} from 'zod';
import type {Database} from '../local-d1.ts';
import {deskCandidate,matches} from '../discovery/read.ts';
import {verificationStatements,primaryAllowed,type Proof} from '../automation/verification.ts';
import {evaluateBundle,permittedLink} from './evaluate.ts';
import {dailyCandidates} from './daily-selection.ts';
import {verificationBase,limits,claimSchema,resultSchema,assignmentSchema,hash,mac,type Assignment} from './contract.ts';
export type VerificationEnvironment={VERIFICATION_RUNNER_ENABLED?:string;VERIFICATION_RUNNER_SECRET?:string;DISCOVERY_INTAKE_SECRET?:string;AUTOMATION_VERIFIER_SECRET?:string};
export type VerificationConfig={secret:string};
export function verificationConfig(env:VerificationEnvironment):VerificationConfig|null{const secret=env.VERIFICATION_RUNNER_SECRET;return env.VERIFICATION_RUNNER_ENABLED==='true'&&/^[a-f0-9]{64}$/.test(secret??'')&&secret!==env.DISCOVERY_INTAKE_SECRET&&secret!==env.AUTOMATION_VERIFIER_SECRET?{secret:secret!}:null;}
const reply=(status:number,body:object)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(status===429?{'Retry-After':'3600'}:{})}});
async function claim(db:Database,input:unknown,bytes:string,now:Date){
 const b=claimSchema.parse(input);if(b.candidateIds&&new Set(b.candidateIds).size!==b.candidateIds.length)return reply(400,{error:'invalid_candidates'});
 const digest=hash(bytes),old=await db.prepare('SELECT digest,assignments,expires_at FROM verification_runner_jobs WHERE id=?').bind(b.runId).first<{digest:string;assignments:string;expires_at:string}>();
 if(old)return old.digest!==digest?reply(409,{error:'idempotency_conflict'}):old.expires_at<=now.toISOString()?reply(409,{error:'job_expired'}):reply(200,{runId:b.runId,expiresAt:old.expires_at,candidates:JSON.parse(old.assignments),replay:true});
 const stamp=now.toISOString(),expires=new Date(now.getTime()+limits.leaseMs).toISOString(),day=Math.floor(now.getTime()/86400000);
 const rows=b.selection==='daily'?await dailyCandidates(db,now,b.limit):(await db.prepare(`SELECT i.*,COALESCE(d.version,0) AS version FROM discovery_inbox i LEFT JOIN discovery_reviews d ON d.candidate_id=i.candidate_id LEFT JOIN verification_runner_claims c ON c.candidate_id=i.candidate_id
 WHERE i.kind='evidence' AND i.edition_id IS NULL AND i.base_state='pending' AND COALESCE(d.state,'pending') IN('pending','deferred') AND(c.candidate_id IS NULL OR c.expires_at<=?)
 AND(? IS NULL OR i.candidate_id IN(SELECT value FROM json_each(?)))
 ORDER BY COALESCE((SELECT max(v.checked_at) FROM verification_runner_results v WHERE v.candidate_id=i.candidate_id),''),i.discovered_at,i.candidate_id LIMIT ?`).bind(stamp,b.candidateIds?JSON.stringify(b.candidateIds):null,b.candidateIds?JSON.stringify(b.candidateIds):null,b.limit).all<{candidate_id:string;evidence_id:number;source:string;external_id:string;payload:string;version:number}>()).results;
 const assignments:Assignment[]=[];
 for(const row of rows){const f=JSON.parse(row.payload),known=await matches(db,f,null,{source:row.source,externalId:row.external_id}),parsed=assignmentSchema.safeParse({id:row.candidate_id,evidenceId:row.evidence_id,source:row.source,externalId:row.external_id,title:f.title,eventUrl:f.eventUrl,category:f.category,fingerprint:hash(row.payload),reviewVersion:row.version,knownDuplicate:known.length>0});if(parsed.success)assignments.push(parsed.data);}
 const guard=randomUUID();
 try{await db.batch([
  db.prepare(`UPDATE verification_runner_limits SET dispatch_day=?,dispatch_count=CASE WHEN dispatch_day=? THEN dispatch_count+1 ELSE 1 END,last_dispatch_at=? WHERE id=1 AND(last_dispatch_at IS NULL OR last_dispatch_at<=?) AND(dispatch_day<>? OR dispatch_count<?) AND NOT EXISTS(SELECT 1 FROM verification_runner_jobs WHERE expires_at>? AND EXISTS(SELECT 1 FROM verification_runner_claims c WHERE c.job_id=verification_runner_jobs.id AND c.expires_at>?))`).bind(day,day,stamp,new Date(now.getTime()-limits.cooldownMs).toISOString(),day,limits.runsPerDay,stamp,stamp),
  db.prepare('INSERT INTO verification_runner_guards VALUES(?,changes()=1)').bind(guard),
  db.prepare('INSERT INTO verification_runner_jobs VALUES(?,?,?,?,?)').bind(b.runId,digest,stamp,expires,JSON.stringify(assignments)),
  ...assignments.map(a=>db.prepare('INSERT INTO verification_runner_claims VALUES(?,?,?) ON CONFLICT(candidate_id) DO UPDATE SET job_id=excluded.job_id,expires_at=excluded.expires_at WHERE verification_runner_claims.expires_at<=?').bind(a.id,b.runId,expires,stamp)),
  db.prepare('DELETE FROM verification_runner_guards WHERE id=?').bind(guard),
 ]);}catch{
  const replay=await db.prepare('SELECT digest,assignments,expires_at FROM verification_runner_jobs WHERE id=?').bind(b.runId).first<{digest:string;assignments:string;expires_at:string}>();
  if(replay?.digest===digest)return reply(200,{runId:b.runId,expiresAt:replay.expires_at,candidates:JSON.parse(replay.assignments),replay:true});return reply(429,{error:'dispatch_cooldown_or_busy'});
 }
 return reply(200,{runId:b.runId,expiresAt:expires,candidates:assignments,replay:false});
}
async function submit(db:Database,input:unknown,bytes:string,now:Date){
 const b=resultSchema.parse(input),id=hash(b.runId+'\n'+b.candidateId),digest=hash(bytes),prior=await db.prepare('SELECT digest,summary FROM verification_runner_results WHERE id=?').bind(id).first<{digest:string;summary:string}>();
 if(prior)return prior.digest===digest?reply(200,{accepted:true,replay:true,summary:JSON.parse(prior.summary)}):reply(409,{error:'idempotency_conflict'});
 const job=await db.prepare('SELECT assignments,created_at,expires_at FROM verification_runner_jobs WHERE id=?').bind(b.runId).first<{assignments:string;created_at:string;expires_at:string}>();
 if(!job||job.expires_at<=now.toISOString())return reply(409,{error:'job_expired'});
 const a=(JSON.parse(job.assignments) as Assignment[]).find(a=>a.id===b.candidateId);
 if(!a||a.fingerprint!==b.fingerprint)return reply(403,{error:'not_assigned'});
 const c=await deskCandidate(db,a.id);
 if(!c||c.kind!=='evidence'||c.stale||c.edition_id||!['pending','deferred'].includes(c.state)||c.version!==a.reviewVersion||hash(c.payload)!==a.fingerprint)return reply(409,{error:'candidate_changed'});
 const documents:Proof[]=b.documents.map(({evidenceLinks:_,evidenceLinkIssues:__,...p})=>p),allowed=new Set([a.eventUrl]);
 if(b.metrics.requests<documents.length||b.metrics.bytes<documents.reduce((n,d)=>n+d.responseBytes,0))return reply(400,{error:'invalid_metrics'});
 for(const [i,p]of documents.entries()){
  if(p.mode!=='live'||Date.parse(p.retrievedAt)<Date.parse(job.created_at)-120000||Date.parse(p.retrievedAt)>now.getTime()+120000||!primaryAllowed(a.source,a.eventUrl)||!allowed.has(p.url)||!permittedLink(a.eventUrl,p.url)||documents.slice(0,i).some(d=>d.url===p.url))return reply(400,{error:'invalid_evidence'});
  if(i===0&&p.url!==a.eventUrl)return reply(400,{error:'primary_required'});
  // Supporting URLs must have appeared on an earlier retrieved official page.
  for(const link of p.links??[])if(permittedLink(a.eventUrl,link.url))allowed.add(link.url);
  for(const link of b.documents[i]!.evidenceLinks??[])if(permittedLink(a.eventUrl,link.url))allowed.add(link.url);
 }
 let summary=evaluateBundle(a,b.documents,now,c.matches.length>0);
 if(typeof summary.facts.applicationUrl==='string'&&(await matches(db,{title:summary.facts.title??a.title,eventUrl:summary.facts.applicationUrl},null,{source:a.source,externalId:a.externalId})).length)summary=evaluateBundle(a,b.documents,now,true);
 if(!documents.length)summary.reasons.push(b.stop);
 const stored={...summary,fingerprint:a.fingerprint,reviewVersion:a.reviewVersion,stop:b.stop,failure:b.failure,metrics:b.metrics},stamp=now.toISOString(),guard=randomUUID();
 if(Buffer.byteLength(JSON.stringify(stored))>60000)return reply(400,{error:'evidence_expansion_limit'});
 // Keep the original primary proof immutable and unsigned. Composite application
 // checks are in the runner summary, not smuggled into a trusted legacy proof.
 const primary=documents[0];
 const statements=[
  db.prepare(`INSERT INTO verification_runner_guards VALUES(?,EXISTS(SELECT 1 FROM verification_runner_claims x JOIN verification_runner_jobs j ON j.id=x.job_id JOIN discovery_inbox i ON i.candidate_id=x.candidate_id LEFT JOIN discovery_reviews r ON r.candidate_id=i.candidate_id WHERE x.candidate_id=? AND x.job_id=? AND x.expires_at>? AND j.expires_at>? AND i.kind='evidence' AND i.edition_id IS NULL AND i.payload=? AND COALESCE(r.version,0)=? AND COALESCE(r.state,'pending') IN('pending','deferred')))` ).bind(guard,a.id,b.runId,stamp,stamp,c.payload,a.reviewVersion),
  ...primary?verificationStatements(db,a.source,a.externalId,a.eventUrl,primary):[],
  ...documents.slice(1).map(p=>{const json=JSON.stringify(p),doc=hash(JSON.stringify([a.source,a.externalId,json]));return db.prepare('INSERT OR IGNORE INTO automation_documents VALUES(?,?,?,?,?,?,?)').bind(doc,a.source,a.externalId,p.url,p.retrievedAt,p.responseHash,json);}),
  db.prepare('INSERT INTO verification_runner_results VALUES(?,?,?,?,?,?,?,?)').bind(id,b.runId,a.id,a.evidenceId,digest,stamp,summary.outcome,JSON.stringify(stored)),
  db.prepare('UPDATE verification_runner_claims SET expires_at=? WHERE candidate_id=? AND job_id=?').bind(stamp,a.id,b.runId),
  db.prepare("UPDATE automation_rechecks SET state=? WHERE candidate_id=? AND state='pending' AND requested_at<=?").bind(documents.length?'completed':'failed',a.id,job.created_at),
  db.prepare('DELETE FROM verification_runner_guards WHERE id=?').bind(guard),
 ];
 try{await db.batch(statements);}catch{const replay=await db.prepare('SELECT digest,summary FROM verification_runner_results WHERE id=?').bind(id).first<{digest:string;summary:string}>();return replay?.digest===digest?reply(200,{accepted:true,replay:true,summary:JSON.parse(replay.summary)}):reply(409,{error:'candidate_changed_or_result_conflict'});}
 return reply(200,{accepted:true,replay:false,summary:stored});
}
export async function verificationApi(request:Request,db:Database,config:VerificationConfig|null,now=new Date()){
 if(!config)return reply(404,{error:'not_available'});
 const url=new URL(request.url);if(url.search||![verificationBase+'/claim',verificationBase+'/results'].includes(url.pathname))return reply(404,{error:'not_available'});
 if(request.method!=='POST')return reply(405,{error:'post_required'});
 if(request.headers.get('Content-Type')?.split(';')[0]?.trim()!=='application/json'||request.headers.has('Content-Encoding'))return reply(415,{error:'json_required'});
 const ts=request.headers.get('X-Verification-Time')??'',id=request.headers.get('X-Verification-Id')??'',authorization=request.headers.get('Authorization')??'',signature=authorization.startsWith('Verification-HMAC ')?authorization.slice(18):'';
 if(!/^\d{10}$/.test(ts)||Math.abs(now.getTime()/1000-Number(ts))>300||!/^([a-f0-9]{64})$/.test(id)||!/^([a-f0-9]{64})$/.test(signature))return reply(401,{error:'unauthorized'});
 if(Number(request.headers.get('Content-Length'))>limits.bytes)return reply(413,{error:'body_too_large'});
 let bytes='';const reader=request.body?.getReader();if(!reader)return reply(400,{error:'empty_body'});
 try{const decoder=new TextDecoder('utf-8',{fatal:true});let size=0;for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limits.bytes){await reader.cancel();return reply(413,{error:'body_too_large'});}bytes+=decoder.decode(value,{stream:true});}bytes+=decoder.decode();}catch{return reply(400,{error:'invalid_body'});}finally{reader.releaseLock();}
 if(id!==hash(url.pathname+'\n'+bytes)||!timingSafeEqual(Buffer.from(signature,'hex'),Buffer.from(mac(config.secret,url.pathname,ts,id,bytes),'hex')))return reply(401,{error:'unauthorized'});
 try{
  const minute=Math.floor(now.getTime()/60000),day=Math.floor(now.getTime()/86400000),rate=await db.prepare(`UPDATE verification_runner_limits SET minute=?,minute_count=CASE WHEN minute=? THEN minute_count+1 ELSE 1 END,day=?,day_count=CASE WHEN day=? THEN day_count+1 ELSE 1 END WHERE id=1 AND(minute<>? OR minute_count<?)AND(day<>? OR day_count<?)`).bind(minute,minute,day,day,minute,limits.apiMinute,day,limits.apiDay).run();
  if(rate.meta.changes!==1)return reply(429,{error:'api_rate_limited'});
  return url.pathname.endsWith('/claim')?await claim(db,JSON.parse(bytes),bytes,now):await submit(db,JSON.parse(bytes),bytes,now);
 }catch(error){return reply(error instanceof SyntaxError||error instanceof ZodError?400:503,{error:error instanceof SyntaxError||error instanceof ZodError?'invalid_payload':'verification_unavailable'});}
}
