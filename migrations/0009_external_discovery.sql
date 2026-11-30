-- Local preparation only. Explicit owner approval is required before remote apply.
CREATE TABLE external_intake_collections (
 id TEXT PRIMARY KEY REFERENCES sync_runs(id),
 manifest TEXT NOT NULL
);
-- statement-break
CREATE TABLE external_intake_receipts (
 id TEXT PRIMARY KEY,
 digest TEXT NOT NULL,
 collection_id TEXT NOT NULL REFERENCES external_intake_collections(id),
 part INTEGER NOT NULL CHECK(part>=0 AND part<32),
 received_at TEXT NOT NULL,
 UNIQUE(collection_id,part)
);
-- statement-break
CREATE INDEX external_intake_receipt_collection ON external_intake_receipts(collection_id,part);
-- statement-break
CREATE TABLE external_intake_limits (
 id INTEGER PRIMARY KEY CHECK(id=1),
 minute INTEGER NOT NULL,
 minute_count INTEGER NOT NULL,
 day INTEGER NOT NULL,
 day_count INTEGER NOT NULL
);
