import type {Database} from '../local-d1.ts';
import type {SourceObservation} from '../importer.ts';

// Shared by reviewed imports and external candidate intake. Never publishes or
// overwrites an approved revision; existing evidence links/history are preserved.
export function evidenceStatement(db:Database,observation:SourceObservation,editionId:string|null,runId:string|null){
 const {source,externalId,feedUrl,checkedAt,fields}=observation;
 return db.prepare(`INSERT INTO source_evidence(source,external_id,edition_id,source_url,checked_at,observation,first_seen_run)
 VALUES(?,?,?,?,?,?,?) ON CONFLICT(source,external_id) DO UPDATE SET
 edition_id=COALESCE(excluded.edition_id,source_evidence.edition_id),source_url=excluded.source_url,
 checked_at=excluded.checked_at,observation=excluded.observation
 WHERE julianday(excluded.checked_at)>=julianday(source_evidence.checked_at)
 OR(source_evidence.edition_id IS NULL AND excluded.edition_id IS NOT NULL)`)
 .bind(source,externalId,editionId,feedUrl,checkedAt,JSON.stringify(fields),runId);
}
