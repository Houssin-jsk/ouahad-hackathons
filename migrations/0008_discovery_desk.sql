-- Append-only versions of source observations. Existing rows are a baseline, not reconstructed history.
CREATE TABLE discovery_evidence (
  id INTEGER PRIMARY KEY,
  source TEXT NOT NULL,
  external_id TEXT NOT NULL,
  source_url TEXT NOT NULL,
  first_seen_at TEXT NOT NULL,
  observation TEXT NOT NULL CHECK (json_valid(observation)),
  UNIQUE (source, external_id, source_url, observation)
);
-- statement-break
INSERT INTO discovery_evidence (source,external_id,source_url,first_seen_at,observation)
  SELECT source,external_id,source_url,checked_at,observation FROM source_evidence;
-- statement-break
CREATE TRIGGER discovery_capture_insert AFTER INSERT ON source_evidence BEGIN
  INSERT INTO discovery_evidence (source,external_id,source_url,first_seen_at,observation)
    SELECT NEW.source,NEW.external_id,NEW.source_url,NEW.checked_at,NEW.observation
    WHERE NOT EXISTS (SELECT 1 FROM discovery_evidence WHERE source=NEW.source AND external_id=NEW.external_id
      AND source_url=NEW.source_url AND observation=NEW.observation);
END;
-- statement-break
CREATE TRIGGER discovery_capture_update AFTER UPDATE ON source_evidence BEGIN
  INSERT INTO discovery_evidence (source,external_id,source_url,first_seen_at,observation)
    SELECT NEW.source,NEW.external_id,NEW.source_url,NEW.checked_at,NEW.observation
    WHERE NOT EXISTS (SELECT 1 FROM discovery_evidence WHERE source=NEW.source AND external_id=NEW.external_id
      AND source_url=NEW.source_url AND observation=NEW.observation);
END;
-- statement-break
CREATE INDEX discovery_evidence_identity ON discovery_evidence (source,external_id,id);
-- statement-break
CREATE TABLE discovery_reviews (
  candidate_id TEXT PRIMARY KEY,
  state TEXT NOT NULL CHECK(state IN ('approved','rejected','deferred','duplicate')),
  version INTEGER NOT NULL,
  assessment TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(assessment)),
  duplicate_of TEXT REFERENCES editions(id),
  actor_user_id TEXT NOT NULL REFERENCES private_users(id),
  occurred_at TEXT NOT NULL,
  note TEXT NOT NULL
);
-- statement-break
CREATE TABLE discovery_actions (
  id INTEGER PRIMARY KEY,
  candidate_id TEXT,
  actor_user_id TEXT NOT NULL REFERENCES private_users(id),
  action TEXT NOT NULL CHECK(action IN ('draft','publish','reject','defer','duplicate','run-start','run-finish')),
  occurred_at TEXT NOT NULL,
  note TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(details))
);
-- statement-break
CREATE INDEX discovery_action_candidate ON discovery_actions(candidate_id,id);
-- statement-break
CREATE TABLE discovery_guards (id TEXT PRIMARY KEY, valid INTEGER NOT NULL CHECK(valid=1));
-- statement-break
CREATE TABLE discovery_claims (identity_key TEXT PRIMARY KEY, edition_id TEXT NOT NULL REFERENCES editions(id));
-- statement-break
CREATE TABLE discovery_commands (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT NOT NULL REFERENCES private_users(id),
  started_at TEXT NOT NULL,
  finished_at TEXT,
  state TEXT NOT NULL CHECK(state IN ('running','completed','failed')),
  run_id TEXT NOT NULL UNIQUE,
  error TEXT
);
-- statement-break
CREATE TABLE discovery_manual_gate (id INTEGER PRIMARY KEY CHECK(id=1), token TEXT, last_started_at TEXT, lease_until TEXT);
-- statement-break
INSERT INTO discovery_manual_gate(id) VALUES(1);
-- statement-break
ALTER TABLE owner_actions ADD COLUMN actor_user_id TEXT REFERENCES private_users(id);
-- statement-break
CREATE VIEW discovery_inbox AS
 SELECT 'e-'||v.id AS candidate_id, 'evidence' AS kind, v.id AS evidence_id,
   s.source, s.external_id, s.source_url, s.checked_at, v.first_seen_at AS discovered_at,
   s.observation AS payload, s.edition_id, NULL AS revision_id, 'pending' AS base_state,
   e.publication_state
 FROM source_evidence s JOIN discovery_evidence v ON v.source=s.source AND v.external_id=s.external_id
   AND v.source_url=s.source_url AND v.observation=s.observation
 LEFT JOIN editions e ON e.id=s.edition_id
 LEFT JOIN edition_revisions a ON a.id=e.approved_revision_id
 WHERE s.edition_id IS NULL OR (e.pending_revision_id IS NULL AND a.id IS NOT NULL AND (EXISTS (
   SELECT 1 FROM json_each(s.observation) j
   WHERE j.key IN ('title','eventUrl','organizer','city','format','countryCode','eventStart','eventEnd',
     'registrationDeadline','submissionDeadline','applicationUrl','rulesUrl','registrationStatus','moroccoEligibility')
   AND j.value IS NOT NULL AND j.value <> 'unknown'
   AND (j.key<>'moroccoEligibility' OR json_extract(s.observation,'$.moroccoEligibility.status')<>'unknown')
   AND json_extract(a.snapshot,'$.'||j.key) IS NOT j.value
 ) OR json_extract(s.observation,'$.sourceText') IS NOT NULL))
 UNION ALL
 SELECT 'r-'||r.id, 'revision', NULL,
   json_extract(r.snapshot,'$.provenance.source'),json_extract(r.snapshot,'$.provenance.externalId'),
   json_extract(r.snapshot,'$.provenance.url'),json_extract(r.snapshot,'$.provenance.checkedAt'),
   r.proposed_at,r.snapshot,e.id,r.id,
   CASE WHEN r.review_state='approved' THEN 'approved' WHEN r.review_state='rejected' THEN 'rejected' ELSE 'pending' END,
   e.publication_state
 FROM edition_revisions r JOIN editions e ON e.id=r.edition_id
 WHERE r.review_state<>'superseded';
