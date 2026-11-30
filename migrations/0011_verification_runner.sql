-- Local Phase 2.3 foundation. Requires a separately approved production release.
CREATE TABLE verification_runner_jobs (
 id TEXT PRIMARY KEY, digest TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL,
 assignments TEXT NOT NULL CHECK(json_valid(assignments))
);
-- statement-break
CREATE TABLE verification_runner_claims (
 candidate_id TEXT PRIMARY KEY, job_id TEXT NOT NULL REFERENCES verification_runner_jobs(id),
 expires_at TEXT NOT NULL
);
-- statement-break
CREATE INDEX verification_runner_claim_job ON verification_runner_claims(job_id);
-- statement-break
CREATE TABLE verification_runner_results (
 id TEXT PRIMARY KEY, job_id TEXT NOT NULL REFERENCES verification_runner_jobs(id),
 candidate_id TEXT NOT NULL, evidence_id INTEGER NOT NULL REFERENCES discovery_evidence(id),
 digest TEXT NOT NULL, checked_at TEXT NOT NULL, outcome TEXT NOT NULL CHECK(outcome IN('needs-review','facts-verified')),
 summary TEXT NOT NULL CHECK(json_valid(summary)), UNIQUE(job_id,candidate_id)
);
-- statement-break
CREATE INDEX verification_runner_history ON verification_runner_results(candidate_id,checked_at DESC);
-- statement-break
CREATE TABLE verification_runner_limits (
 id INTEGER PRIMARY KEY CHECK(id=1), minute INTEGER NOT NULL DEFAULT 0, minute_count INTEGER NOT NULL DEFAULT 0,
 day INTEGER NOT NULL DEFAULT 0, day_count INTEGER NOT NULL DEFAULT 0,
 dispatch_day INTEGER NOT NULL DEFAULT 0, dispatch_count INTEGER NOT NULL DEFAULT 0, last_dispatch_at TEXT
);
-- statement-break
INSERT INTO verification_runner_limits(id) VALUES(1);
-- statement-break
CREATE TABLE verification_runner_guards (id TEXT PRIMARY KEY,valid INTEGER NOT NULL CHECK(valid=1));
