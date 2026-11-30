import type {Database} from '../local-d1.ts';
import registry from '../../data/discovery-registry.json' with {type:'json'};
export const refreshDays={unavailable:1,unknown:7,open:1} as const;
// Existing evidence/receipt indexes support identity lookup. No migration or AI.
// Exclude shared index-page retrieval hashes from material-change comparison:
// refreshing an index must not resurrect every unchanged expired opportunity.
export async function dailyCandidates(db:Database,now:Date,limit:number){
 // Calendar-day freshness avoids skipping alternate runs when yesterday's job
 // finished a few minutes later than today's scheduled start (both are UTC).
 const stamp=now.toISOString(),day=stamp.slice(0,10)+'T00:00:00.000Z',week=new Date(Date.parse(day)-(refreshDays.unknown-1)*86400000).toISOString();
 const audited=registry.filter(s=>s.enabled&&s.state==='approved').map(s=>({source:s.id,prefix:new URL(['emi-news','add-news','hcp-tanger'].includes(s.id)?s.linkPrefix:'/',s.url).href}));
 return (await db.prepare(`WITH current AS (
 SELECT i.*,COALESCE(d.version,0) AS version,
 (SELECT json_object('checked',v.checked_at,'stop',json_extract(v.summary,'$.stop'),'registration',json_extract(v.summary,'$.registration'),'observation',e.observation)
  FROM discovery_evidence e JOIN verification_runner_results v ON v.candidate_id='e-'||e.id
  WHERE e.source=i.source AND e.external_id=i.external_id ORDER BY v.checked_at DESC,v.rowid DESC LIMIT 1) AS previous,
 (SELECT requested_at FROM automation_rechecks WHERE candidate_id=i.candidate_id AND state='pending') AS recheck
 FROM discovery_inbox i LEFT JOIN discovery_reviews d ON d.candidate_id=i.candidate_id
 LEFT JOIN verification_runner_claims c ON c.candidate_id=i.candidate_id
 WHERE i.kind='evidence' AND i.edition_id IS NULL AND i.base_state='pending' AND COALESCE(d.state,'pending') IN('pending','deferred')
 AND(c.candidate_id IS NULL OR c.expires_at<=?)
 AND EXISTS(SELECT 1 FROM json_each(?) a WHERE json_extract(a.value,'$.source')=i.source
 AND instr(json_extract(i.payload,'$.eventUrl'),json_extract(a.value,'$.prefix'))=1)
 ), ranked AS (
 SELECT *,CASE WHEN recheck>COALESCE(json_extract(previous,'$.checked'),'') THEN 0 WHEN previous IS NULL THEN 1
 WHEN json_remove(payload,'$.retrieval')<>json_remove(json_extract(previous,'$.observation'),'$.retrieval') THEN 2 ELSE 3 END AS priority
 FROM current
 ) SELECT candidate_id,evidence_id,source,external_id,payload,version FROM ranked
 WHERE priority<3 OR (
 COALESCE(json_extract(previous,'$.stop'),'')<>'closed_or_historical' AND COALESCE(json_extract(previous,'$.registration'),'')<>'closed'
 AND json_extract(previous,'$.checked')<CASE WHEN json_extract(previous,'$.stop') IN('unavailable','access_restricted','budget_exhausted','invalid_document') OR json_extract(previous,'$.registration')='open' THEN ? ELSE ? END)
 ORDER BY priority,CASE WHEN priority<3 THEN discovered_at END DESC,json_extract(previous,'$.checked'),candidate_id LIMIT ?`)
 .bind(stamp,JSON.stringify(audited),day,week,limit).all<{candidate_id:string;evidence_id:number;source:string;external_id:string;payload:string;version:number}>()).results;
}
