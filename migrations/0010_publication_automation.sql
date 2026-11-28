-- Publication infrastructure. Disabled by default; no historical notification backfill.
CREATE TABLE automation_control (
 id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN(0,1)),
 emergency_stop INTEGER NOT NULL DEFAULT 1 CHECK(emergency_stop IN(0,1)), notifications_enabled INTEGER NOT NULL DEFAULT 0 CHECK(notifications_enabled IN(0,1)),
 version INTEGER NOT NULL DEFAULT 1, max_per_run INTEGER NOT NULL DEFAULT 1 CHECK(max_per_run BETWEEN 1 AND 3),
 updated_by TEXT REFERENCES private_users(id), updated_at TEXT, lease TEXT, lease_until TEXT
);
-- statement-break
INSERT INTO automation_control(id) VALUES(1);
-- statement-break
CREATE TABLE automation_sources (source TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN(0,1)), version INTEGER NOT NULL DEFAULT 1, updated_by TEXT REFERENCES private_users(id), updated_at TEXT);
-- statement-break
CREATE TABLE automation_documents (id TEXT PRIMARY KEY, source TEXT NOT NULL, external_id TEXT NOT NULL, url TEXT NOT NULL, retrieved_at TEXT NOT NULL, digest TEXT NOT NULL, proof TEXT NOT NULL CHECK(json_valid(proof)), UNIQUE(source,external_id,id));
-- statement-break
CREATE TABLE automation_verifications (id INTEGER PRIMARY KEY, source TEXT NOT NULL, external_id TEXT NOT NULL, document_id TEXT REFERENCES automation_documents(id), checked_at TEXT NOT NULL, fingerprint TEXT NOT NULL, result TEXT NOT NULL CHECK(json_valid(result)), UNIQUE(source,external_id,fingerprint));
-- statement-break
CREATE INDEX automation_verification_current ON automation_verifications(source,external_id,id DESC);
-- statement-break
CREATE TABLE automation_runs (id TEXT PRIMARY KEY, actor_user_id TEXT NOT NULL REFERENCES private_users(id), started_at TEXT NOT NULL, finished_at TEXT, state TEXT NOT NULL, published_count INTEGER NOT NULL DEFAULT 0 CHECK(published_count BETWEEN 0 AND 3));
-- statement-break
CREATE TABLE automation_decisions (id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES automation_runs(id), candidate_id TEXT NOT NULL, verification_id INTEGER REFERENCES automation_verifications(id), policy_version INTEGER NOT NULL, outcome TEXT NOT NULL, reasons TEXT NOT NULL CHECK(json_valid(reasons)), occurred_at TEXT NOT NULL, UNIQUE(run_id,candidate_id));
-- statement-break
CREATE TABLE automation_publications (edition_id TEXT PRIMARY KEY REFERENCES editions(id), revision_id TEXT NOT NULL REFERENCES edition_revisions(id), candidate_id TEXT NOT NULL UNIQUE, decision_id TEXT NOT NULL UNIQUE REFERENCES automation_decisions(id), published_at TEXT NOT NULL);
-- statement-break
CREATE TABLE automation_guards (id TEXT PRIMARY KEY, valid INTEGER NOT NULL CHECK(valid=1));
-- statement-break
CREATE TABLE automation_settings_audit (id INTEGER PRIMARY KEY, actor_user_id TEXT NOT NULL REFERENCES private_users(id), occurred_at TEXT NOT NULL, settings TEXT NOT NULL CHECK(json_valid(settings)));
-- statement-break
CREATE TABLE automation_rechecks (candidate_id TEXT PRIMARY KEY, requested_by TEXT NOT NULL REFERENCES private_users(id), requested_at TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pending');
-- statement-break
CREATE TABLE publication_notifications (id TEXT PRIMARY KEY, edition_id TEXT NOT NULL UNIQUE REFERENCES editions(id), revision_id TEXT NOT NULL REFERENCES edition_revisions(id), mode TEXT NOT NULL CHECK(mode IN('automatic','manual')), snapshot TEXT NOT NULL CHECK(json_valid(snapshot)), summary TEXT NOT NULL, created_at TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pending', delivery_id TEXT, error TEXT);
-- statement-break
CREATE TABLE publication_notification_outbox (notification_id TEXT PRIMARY KEY REFERENCES publication_notifications(id), captured_at TEXT NOT NULL, language TEXT NOT NULL, message TEXT NOT NULL CHECK(json_valid(message)));
-- statement-break
CREATE TABLE owner_publication_tests (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES private_users(id), language TEXT NOT NULL CHECK(language IN('en','fr','ar')), created_at TEXT NOT NULL, delivery_id TEXT UNIQUE);
-- statement-break
CREATE TRIGGER capture_new_publication AFTER INSERT ON owner_actions WHEN NEW.action='publish' BEGIN
 INSERT OR IGNORE INTO publication_notifications(id,edition_id,revision_id,mode,snapshot,summary,created_at)
 SELECT 'publication:'||NEW.edition_id,NEW.edition_id,NEW.revision_id,
 CASE WHEN EXISTS(SELECT 1 FROM automation_publications p WHERE p.edition_id=NEW.edition_id AND p.revision_id=NEW.revision_id) THEN 'automatic' ELSE 'manual' END,
 r.snapshot,COALESCE(NEW.note,'Owner approved publication'),NEW.occurred_at FROM edition_revisions r WHERE r.id=NEW.revision_id;
END;
-- statement-break
CREATE TABLE email_deliveries_v10 (
 id TEXT PRIMARY KEY NOT NULL, kind TEXT NOT NULL CHECK(kind IN('signin','reminder-address','reminder','publication')),
 user_id TEXT REFERENCES private_users(id), challenge_id TEXT, reminder_id TEXT, generation INTEGER, encrypted_payload TEXT,
 state TEXT NOT NULL DEFAULT 'queued' CHECK(state IN('queued','sending','retry_wait','quota_wait','provider_accepted','cancelled','failed','unknown')),
 attempts INTEGER NOT NULL DEFAULT 0, uncertain INTEGER NOT NULL DEFAULT 0 CHECK(uncertain IN(0,1)), next_attempt_at TEXT NOT NULL,
 first_attempt_at TEXT, expires_at TEXT NOT NULL, provider_id TEXT, accepted_at TEXT, error_code TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
-- statement-break
INSERT INTO email_deliveries_v10 SELECT * FROM email_deliveries;
-- statement-break
CREATE TABLE email_budget_reservations_v10 (delivery_id TEXT NOT NULL REFERENCES email_deliveries_v10(id), bucket TEXT NOT NULL, lane TEXT NOT NULL CHECK(lane IN('codes','reminders')), PRIMARY KEY(delivery_id,bucket));
-- statement-break
INSERT INTO email_budget_reservations_v10 SELECT * FROM email_budget_reservations;
-- statement-break
DROP TABLE email_budget_reservations;
-- statement-break
DROP TABLE email_deliveries;
-- statement-break
ALTER TABLE email_deliveries_v10 RENAME TO email_deliveries;
-- statement-break
ALTER TABLE email_budget_reservations_v10 RENAME TO email_budget_reservations;
-- statement-break
CREATE INDEX email_deliveries_due ON email_deliveries(state,next_attempt_at,kind);
-- statement-break
CREATE INDEX email_deliveries_owner ON email_deliveries(user_id,created_at);
