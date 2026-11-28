import {verificationStatements} from '../automation/verification.ts';
import {timingSafeEqual} from 'node:crypto';
import type {Database} from '../local-d1.ts';
import {evidenceStatement} from './evidence-write.ts';
import {intakePath,intakeLimits,digest,signature,validateIntake,batchId,manifest} from './intake-contract.ts';
export type IntakeEnvironment={DISCOVERY_INTAKE_ENABLED?:string;DISCOVERY_INTAKE_SECRET?:string;DISCOVERY_INTAKE_ALLOW_RECORDED?:string};
export function intakeConfig(env:IntakeEnvironment,local=false){return env.DISCOVERY_INTAKE_ENABLED==='true'&&typeof env.DISCOVERY_INTAKE_SECRET==='string'&&/^[\x21-\x7e]{32,128}$/.test(env.DISCOVERY_INTAKE_SECRET)?{secret:env.DISCOVERY_INTAKE_SECRET,allowRecorded:local&&env.DISCOVERY_INTAKE_ALLOW_RECORDED==='true'}:null;}
export type IntakeConfig=NonNullable<ReturnType<typeof intakeConfig>>;
export async function discoveryIntake(request:Request,db:Database,config:IntakeConfig|null,now=new Date()){
 const reply=(status:number,result:object)=>Response.json(result,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(status===429?{'Retry-After':'60'}:{})}});
 if(!config)return reply(404,{error:'not_available'});
 const url=new URL(request.url);if(url.pathname!==intakePath||url.search)return reply(400,{error:'invalid_route'});
 if(request.method!=='POST')return reply(405,{error:'method_not_allowed'});
 if(request.headers.get('Content-Type')?.split(';')[0]?.trim()!=='application/json'||request.headers.has('Content-Encoding'))return reply(415,{error:'json_required'});
 const ts=request.headers.get('X-Discovery-Timestamp')??'',id=request.headers.get('X-Discovery-Id')??'',authorization=request.headers.get('Authorization')??'',mac=authorization.startsWith('Discovery-HMAC ')?authorization.slice(15):'';
 if(!/^\d{10}$/.test(ts)||Math.abs(Math.floor(now.getTime()/1000)-Number(ts))>intakeLimits.clockSkew||!/^[a-f0-9]{64}$/.test(id)||!/^[a-f0-9]{64}$/.test(mac))return reply(401,{error:'unauthorized'});
 if(Number(request.headers.get('Content-Length')??0)>intakeLimits.bytes)return reply(413,{error:'body_too_large'});
 const chunks:Uint8Array[]=[];let size=0;const reader=request.body?.getReader();if(!reader)return reply(400,{error:'empty_body'});
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>intakeLimits.bytes){await reader.cancel();return reply(413,{error:'body_too_large'});}chunks.push(value);}}catch{return reply(400,{error:'invalid_body'});}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 if(!timingSafeEqual(Buffer.from(signature(config.secret,ts,id,bytes),'hex'),Buffer.from(mac,'hex')))return reply(401,{error:'unauthorized'});
 try{
  const minute=Math.floor(now.getTime()/60000),day=Math.floor(now.getTime()/86400000);
  const rate=await db.prepare(`INSERT INTO external_intake_limits VALUES(1,?,1,?,1) ON CONFLICT(id) DO UPDATE SET minute=excluded.minute,minute_count=CASE WHEN minute=excluded.minute THEN minute_count+1 ELSE 1 END,day=excluded.day,day_count=CASE WHEN day=excluded.day THEN day_count+1 ELSE 1 END WHERE(minute<>excluded.minute OR minute_count<?)AND(day<>excluded.day OR day_count<?)`).bind(minute,day,intakeLimits.minute,intakeLimits.day).run();
  if(rate.meta.changes!==1)return reply(429,{error:'rate_limited'});
  let b;try{b=validateIntake(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)),now);if(id!==batchId(b)||b.retrieval.mode==='recorded'&&!config.allowRecorded)throw new Error();}catch{return reply(400,{error:'invalid_batch'});}
  const bodyDigest=digest(bytes),prior=await db.prepare('SELECT digest FROM external_intake_receipts WHERE id=?').bind(id).first<string>('digest');
  if(prior)return prior===bodyDigest?reply(200,{accepted:true,replay:true}):reply(409,{error:'idempotency_conflict'});
  const job=`external:${b.runId}:${b.source}`,child=job+':source',token=manifest(b),stamp=now.toISOString(),c=b.candidate,roster=JSON.stringify({transport:'external-v1',source:b.source,manifest:token});
  const statements=[
   db.prepare("INSERT OR IGNORE INTO sync_runs VALUES(?,'manual',?,?)").bind(job,b.checkedAt,roster),
   db.prepare("INSERT OR IGNORE INTO sync_source_runs(id,job_id,source,started_at,outcome,attempts)VALUES(?,?,?,?,'running',?)").bind(child,job,b.source,b.checkedAt,b.retrieval.requests),
   db.prepare('INSERT OR IGNORE INTO external_intake_collections VALUES(?,?)').bind(job,token),
   db.prepare('INSERT INTO sync_guards VALUES(?,EXISTS(SELECT 1 FROM external_intake_collections c JOIN sync_runs j ON j.id=c.id JOIN sync_source_runs r ON r.job_id=j.id WHERE c.id=? AND c.manifest=? AND j.roster_token=? AND r.id=? AND r.source=?))').bind(id,job,token,roster,child,b.source),
   db.prepare('INSERT INTO external_intake_receipts VALUES(?,?,?,?,?)').bind(id,bodyDigest,job,b.part,stamp),
  ];
  if(c){const {externalId,...fields}=c;statements.push(evidenceStatement(db,{source:b.source,externalId,feedUrl:b.retrieval.url,checkedAt:b.checkedAt,fields:{...fields,retrieval:b.retrieval}},null,child));}
  if(c&&b.verification)statements.push(...verificationStatements(db,b.source,c.externalId,c.eventUrl,b.verification));
  statements.push(
   db.prepare(`UPDATE sync_source_runs SET outcome=?,error=?,finished_at=?,duration_ms=?,new_candidates=(SELECT count(*) FROM source_evidence WHERE first_seen_run=? AND edition_id IS NULL) WHERE id=? AND(SELECT count(*) FROM external_intake_receipts WHERE collection_id=?)=?`).bind(b.outcome,b.error??null,stamp,Math.max(0,now.getTime()-Date.parse(b.checkedAt)),child,child,job,b.parts),
   db.prepare(`INSERT INTO source_health(source,last_attempt_at,last_success_at,error,missing_reviewed_ids) SELECT ?,?,CASE WHEN ?='success' THEN ? ELSE NULL END,?,'[]' WHERE(SELECT count(*) FROM external_intake_receipts WHERE collection_id=?)=? ON CONFLICT(source) DO UPDATE SET last_attempt_at=excluded.last_attempt_at,last_success_at=COALESCE(excluded.last_success_at,source_health.last_success_at),error=excluded.error WHERE excluded.last_attempt_at>=source_health.last_attempt_at`).bind(b.source,b.checkedAt,b.outcome,b.checkedAt,b.error??null,job,b.parts),
   db.prepare('DELETE FROM sync_guards WHERE id=?').bind(id),
  );
  try{await db.batch(statements);}catch(error){
   const concurrent=await db.prepare('SELECT digest FROM external_intake_receipts WHERE id=?').bind(id).first<string>('digest');if(concurrent===bodyDigest)return reply(200,{accepted:true,replay:true});return /constraint/i.test(String(error))?reply(409,{error:'collection_conflict'}):reply(503,{error:'intake_unavailable'});
  }
  return reply(200,{accepted:true,replay:false});
 }catch{return reply(503,{error:'intake_unavailable'});}
}
