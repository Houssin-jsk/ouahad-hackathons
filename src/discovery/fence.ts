import {createHash} from 'node:crypto';
import type {Database} from '../local-d1.ts';

// A conservative Phase 1 fence. Only catalog heads and current evidence identities are included;
// private data, fetch timestamps and unrelated review notes are not part of this token.
// Capture before reading a candidate, compare the browser tag, then check the same SQL in the
// mutation's D1 transaction. Any intervening source/catalog change requires a fresh review.
export const reviewStateSql=`SELECT json_object(
 'catalog',(SELECT json_group_array(json_array(id,pending_revision_id,approved_revision_id,publication_state,last_fingerprint))
   FROM (SELECT id,pending_revision_id,approved_revision_id,publication_state,last_fingerprint FROM editions ORDER BY id)),
 'evidence',(SELECT json_group_array(json_array(id,edition_id)) FROM (
   SELECT v.id,s.edition_id FROM source_evidence s JOIN discovery_evidence v
    ON v.source=s.source AND v.external_id=s.external_id AND v.source_url=s.source_url AND v.observation=s.observation
   ORDER BY v.id))) AS token`;
export async function reviewState(db:Database){return (await db.prepare(reviewStateSql).first<string>('token'))!;}
export const reviewTag=(token:string)=>createHash('sha256').update(token).digest('hex');
