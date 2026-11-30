# Discovery Desk: Wrangler migration release path

**Subsequent backup gate:** [fresh production backup and isolated restore verification](discovery-production-backup-verification.md) now records the owner-authorized production export and successful remote restoration. Statements below that no production export had occurred describe the original transport review; no production migration or deployment has occurred.

This supplements and supersedes the remote-transport blocker in the [Phase 1 release review](discovery-desk-release-review.md). No commit, push, Worker deployment, production migration, production export or production data write was performed. The existing `cf` build/deploy system and both Cron expressions are unchanged. No inference or Phase 2 component is enabled.

**Updated recommendation: GO for the validated, controlled Wrangler migration path.** The transport blocker is resolved by the remote results below. Production execution is still gated by owner approval, a fresh privately verified production backup/recovery copy, the exact approved artifact and explicit owner configuration; none of those production mutations is authorized by this report.

## Transport and history

Use the pinned **Wrangler 4.165.0 `d1 migrations apply --remote`** command, not the custom `cf d1 query --batch` migration adapter. Cloudflare documents failed-migration rollback and backup capture for this command in [Wrangler commands](https://developers.cloudflare.com/d1/wrangler-commands/#d1-migrations-apply). [Migration configuration](https://developers.cloudflare.com/d1/reference/migrations/) supports a selected directory and tracking table. The installed command help contains the same rollback behavior. Its source appends the history INSERT to the SQL migration and submits that command through its migration execution path; this is not our array-of-queries REST adapter. No general equivalence between `cf`, Wrangler and arbitrary REST batches is claimed.

Production is **`ouahad-hackathons-production` / `eee8ef16-7e86-474a-bc4f-c6a9c95c8989`**, account `d3403626f6382d917bac34c5281ce279`. Read-only preflight confirmed canonical migrations 0001–0007 with all seven matching checksums, zero foreign-key violations, and only 0008 pending.

Directly pointing Wrangler at `catalog_migrations` is incompatible: that table has a required checksum and no Wrangler `id` column. Pointing its default empty ledger at the whole repository would incorrectly propose old migrations. The prepared release pack instead contains:

- A **byte-identical** copy of only `0008_discovery_desk.sql` in its migration directory. Original migration files are never rewritten.
- A D1-only `wrangler.json` with one explicit account, name and UUID; no Worker entry point, assets, routes, secrets or Cron configuration.
- A standard-shaped `discovery_wrangler_migrations` transport journal. It tracks the one migration run by this transport; it does not pretend Wrangler ran 0001–0007.
- An AFTER INSERT journal trigger, `discovery_wrangler_checksum`, which accepts only 0008 and inserts its exact checksum into the existing canonical ledger. That INSERT is in the **same Wrangler migration transaction** as 0008 and its journal row. Failure rolls back all of them. Existing history rows are untouched.

`src/migrations/wrangler-release.ts` checks all prior checksums, expected journal/trigger definitions and ledger agreement. An unexpected or partially applied schema fails closed. The old checksum runner subsequently sees all eight records and applies nothing. Future migrations require a separate review; this release pack cannot silently apply 0009.

The verified 0008 file SHA-256 is `7968d77817702a4549628abf0fa01e06fa01f3e5cfa50ad9fb6804ba53ad51c8`. Its canonical ledger checksum normalizes CRLF exactly as the existing runner does; the manifest records both hashes.

## Remote rehearsal evidence

Authenticated `wrangler whoami --json` showed a logged-in OAuth identity with `d1:write` and the same account as `cf`. No credential was copied between clients or printed. The runner verifies each database name/UUID and its explicit config **before every mutation/export/restore**, and rejects production or unrelated database identities.

| Disposable target | UUID |
| --- | --- |
| `ouahad-discovery-rehearsal-b23f87ec-stage` | `773af631-dfe8-4a3e-8af3-66f3f7e864e4` |
| `ouahad-discovery-rehearsal-999cc8b0-restore` | `3b912bc3-d58a-4af9-9cdc-03bfcb642afb` |

The dataset has the original seven schemas/checksums, ten recorded real catalog drafts/editions with two approved, and synthetic private accounts, identity mappings, a session, saves, accepted private stages, reminder settings, waiting reminders and a queued-delivery sentinel. No real production private rows or valid login credentials were copied. Neither database is attached to a Worker, public hostname or scheduled job. Four databases total are within the [currently documented Free allowance of ten](https://developers.cloudflare.com/d1/platform/limits/); the runner imposes a stricter five-database rehearsal ceiling. Fixtures and exports are small; no plan or billing was upgraded.

Evidence is in `.local/remote-migration-review/run-zSbq58/`, including command outcome hashes, resources, exact bookmarks, raw/prepared backup hashes and `report.json`. The log is `.local/remote-migration-verification.log`. Failed exploratory runs are separate from the final pass; no local fixture is presented as remote evidence.

The final remote run completed **2026-11-21 20:40:29 UTC**. All six checks below passed. Its raw pre-migration backup SHA-256 is `17d7e8a8176175b1a62471950f23aa7675f1d6fac818db67806e10d7e12d46fd`; the independently retained prepared restore artifact is `f7fb3d5467771a0fb0c67844fb262729c82ba486eb5c76c051189273fe8b2446`. These are synthetic rehearsal artifacts, not hashes or backups of private production records.

The rehearsal verifies:

1. Wrangler lists **only 0008**. A deliberate failure on its final journal write rolls back 0008's DDL, evidence backfill, new actor column and both ledgers, preserving every previous row and schema object.
2. Removing the disposable fault lets the **unchanged** migration succeed. Legacy-column row counts/digests and foreign keys are checked.
3. A separate disposable 0009 changes existing private rows, creates a probe table, then fails on a duplicate-key runtime constraint. All data/DDL changes roll back; 0008 remains applied. That fixture never goes into the repository's migration directory or a production release pack.
4. Interrupted journal setup resumes by validating the existing journal and installing the missing mirror. A simulated lost acknowledgement/application deployment interruption resumes with no pending migrations, no repeated backfill and one canonical checksum record.
5. An actual **pre-0008 remote SQL backup** is restored into the second remote database and checked against every source table's row digest/count, schema object names and foreign keys.
6. An exact saved Time Travel bookmark restores the first database after a disposable private-row mutation; restored table digests match the checkpoint. No production recovery was attempted.

To repeat on fresh disposable resources, after checking account capacity:

```powershell
npx.cmd --yes --package=node@24.22.0 --call 'node scripts/verify-remote-migration.ts --create-disposable-staging'
```

The script can resume its own recorded run with `--resume <run-folder>`; it never derives a recovery bookmark from filesystem/log timestamps. An earlier rehearsal exposed an unsafe timestamp fallback selecting an empty checkpoint; that fallback was removed. Resume now requires a saved exact bookmark or stops.

## Backup restoration finding

The raw official D1 export **did not import directly** for this schema: it inserted child data before the `sync_source_runs` parent table existed. `defer_foreign_keys` can defer missing rows, not a missing table definition. This was observed on the disposable remote recovery database.

Preserve the raw export unchanged. `prepare-d1-restore.ts` makes a **separate restore artifact**, using the installed pinned Wrangler SQL splitter and a temporary in-memory SQLite loader. Foreign keys are disabled only while loading that memory database; its full FK check must pass before a restore file is emitted. The file creates tables/indexes/views first, inserts parents before children, restores edition revision heads/publication states in a second pass, and creates triggers last. Remote foreign-key enforcement remains on. Every final value is preserved; the raw SQL backup and migration 0008 are not altered. Unsupported SQL/cycles are refused. Quoted semicolons, trigger replay and cyclic edition heads have regression coverage.

Keep both files and their hashes. A file hash alone is not proof of restorability: import the prepared artifact into an empty, isolated recovery D1 and compare manifests. Production's fresh backup must pass this verification before production migration; the rehearsal verifies the procedure with representative data, not an unmade production backup.

## Owner-gated production procedure

Everything below is **future release work**, not executed here. Use the approved SHA, Node 24.22+, the existing account/profile and this pinned Wrangler version. Do not change OAuth, email settings, DNS, application data or either Cron expression. Coordinate the short D1-unavailable export/migration interval between existing jobs; do not disable their schedules. If a stable verification window cannot be obtained, postpone rather than assume a backup matches.

### Read-only preflight and release files

```powershell
$migrationPlan = npx.cmd --yes --package=node@24.22.0 --call 'node scripts/prepare-d1-release.ts --database eee8ef16-7e86-474a-bc4f-c6a9c95c8989 --account d3403626f6382d917bac34c5281ce279' | Out-String | ConvertFrom-Json
$d1ReleaseDb = $migrationPlan.databaseName
$wranglerReleaseConfig = $migrationPlan.config
if ($migrationPlan.databaseId -ne 'eee8ef16-7e86-474a-bc4f-c6a9c95c8989') { throw 'Wrong production UUID' }
```

This command reads schema/history/FKs and writes only local pack files. It checks account overrides. Check presence/profile selection for `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and Wrangler/profile overrides without displaying their values. `OUAHAD_D1_PATH` does not select a remote target. Do not load local demo/email env files. Check that the pack contains only 0008 and its file hash matches the approved manifest. Do **not** run Wrangler migration listing on unprepared production yet: Wrangler can initialize its journal even for `migrations list`.

### Fresh backup and proof of restore

Choose an owner-controlled encrypted directory outside the repository, OneDrive and shared screenshot/output locations. Verify its Windows ACLs/encryption; a POSIX file mode is not a Windows ACL guarantee. Never attach dumps or row values to chat. The following variables are operator-selected private paths, not credentials:

```powershell
$privateBackupDirectory = Read-Host 'Approved encrypted backup directory outside Git and OneDrive'
$rawBackup = Join-Path $privateBackupDirectory 'before-discovery-0008-raw.sql'
$restoreBackup = Join-Path $privateBackupDirectory 'before-discovery-0008-restore.sql'
$beforeManifest = Join-Path $privateBackupDirectory 'before-export.json'
$afterManifest = Join-Path $privateBackupDirectory 'after-export.json'
$restoredManifest = Join-Path $privateBackupDirectory 'restored-copy.json'
.\node_modules\.bin\wrangler.cmd d1 time-travel info $d1ReleaseDb --config $wranglerReleaseConfig --json
# Save that exact bookmark securely with its UUID/time and the current Worker version.
node scripts/d1-backup-manifest.ts capture $migrationPlan.databaseId $beforeManifest
.\node_modules\.bin\wrangler.cmd d1 export $d1ReleaseDb --remote --compatibility d1 --output $rawBackup --skip-confirmation --config $wranglerReleaseConfig
node scripts/d1-backup-manifest.ts capture $migrationPlan.databaseId $afterManifest
node scripts/d1-backup-manifest.ts compare $beforeManifest $afterManifest
node scripts/prepare-d1-restore.ts $rawBackup $restoreBackup
```

Use unused filenames; the preparation/manifest tools refuse overwrites. If before/after manifests differ, stop and investigate legitimate concurrent activity privately, then obtain a fresh stable backup; do not modify production records to make hashes match. [Export can block other D1 requests](https://developers.cloudflare.com/d1/best-practices/import-export-data/). Record the raw and prepared hashes and preserve the original backup.

Restore into a **fresh, empty, unbound recovery database**, never production or a populated test store. Check account capacity first, verify its returned UUID/name with `cf d1 get`, explicitly reject the production UUID, and prepare a D1-only config containing that one recovery UUID. Then:

```powershell
# $recoveryDbName, $recoveryDbId and $recoveryConfig must come from that verified empty target.
if ($recoveryDbId -eq $migrationPlan.databaseId) { throw 'Recovery must not target production' }
.\node_modules\.bin\wrangler.cmd d1 execute $recoveryDbName --remote --file $restoreBackup --yes --config $recoveryConfig
node scripts/d1-backup-manifest.ts capture $recoveryDbId $restoredManifest
node scripts/d1-backup-manifest.ts compare $beforeManifest $restoredManifest
```

The comparison checks all table digests/counts, schema objects and zero FK violations without printing private rows. Keep the recovery database isolated from Workers/Cron; it contains authentication/delivery state. If any check fails, do not migrate. Creating the fresh recovery target and importing the **actual** production backup remain owner-approved release operations; only the synthetic rehearsal was performed here.

### Initialize transport metadata, then migrate

Only after the backup has passed restore verification and owner approval:

```powershell
if (-not $migrationPlan.journalReady) {
  .\node_modules\.bin\wrangler.cmd d1 execute $d1ReleaseDb --remote --file (Join-Path $migrationPlan.folder 'journal.sql') --yes --config $wranglerReleaseConfig
  if ($LASTEXITCODE -ne 0) { throw 'Journal setup failed; stop' }
}
if (-not $migrationPlan.mirrorReady) {
  .\node_modules\.bin\wrangler.cmd d1 execute $d1ReleaseDb --remote --file (Join-Path $migrationPlan.folder 'mirror.sql') --yes --config $wranglerReleaseConfig
  if ($LASTEXITCODE -ne 0) { throw 'Checksum mirror setup failed; stop' }
}
# Repeat the read-only preflight and require both readiness flags before continuing.
.\node_modules\.bin\wrangler.cmd d1 migrations list $d1ReleaseDb --remote --config $wranglerReleaseConfig
# Inspect: exactly 0008, then approve the command's confirmation:
.\node_modules\.bin\wrangler.cmd d1 migrations apply $d1ReleaseDb --remote --config $wranglerReleaseConfig
```

Transport metadata is additive and contains no fabricated earlier application history. Setup steps are individual DDL operations; if interrupted, the read-only tool validates the partial setup and reports the missing piece. Do not run `catalog migrate --remote`, `cf d1 migrations apply`, or a default Wrangler config as an alternative during this release.

Afterwards, repeat `prepare-d1-release.ts`: both journals must agree on 0008, all eight checksums must match, FKs must be clean and pending must be empty. Compare legacy rows against the approved baseline, allowing only explained concurrent user activity; check evidence-backfill counts and old owner-action actors remaining null. A second Wrangler apply must say no migrations. If the CLI acknowledgement was lost, inspect these facts before retrying; do not infer failure or replay SQL fragments.

### Application order and recovery

Keep the Desk disabled while migrating; the old Worker can use the additive schema. Run typecheck, core/browser and built-Worker checks on the exact approved commit. Deploy the existing `cf` prebuilt/no-provision artifact only after migration integrity passes. Configure explicit internal owner IDs separately; keep production HTTP manual discovery off. Verify owner Google login, non-owner denial and direct-request protection, public catalog/assets/locales, private tracking, hidden production outboxes and existing schedules. Do not publish a test listing or send test email implicitly.

Prefer **code rollback with the additive D1 schema left in place** for a Worker defect. Record the old Worker version before release. This preserves concurrent private writes. If setup/migration fails, inspect schema and both ledgers; the validated Wrangler migration failure rolls back that migration, while earlier successful work remains. Stop on unexplained state; do not edit checksums or drop tables to force retry.

Full production database restoration is a separate owner-authorized incident action: use the exact saved bookmark within [Time Travel retention](https://developers.cloudflare.com/d1/reference/time-travel/), preserve a current undo bookmark, coordinate writers/delivery behavior, and reconcile post-bookmark private activity and provider-accepted emails before resuming. Do not change Cron expressions or guess timestamps. Restoring older queued-mail state can replay messages; no automatic full production restore is part of this rollout.

## Checks, limits and retained resources

```powershell
npm.cmd run typecheck
npx.cmd --yes --package=node@24.22.0 --call 'npm test'
npx.cmd --yes --package=node@24.22.0 --call 'node --test test/browser/discovery.test.ts'
npx.cmd --yes --package=node@24.22.0 --call 'npm run test:production'
```

The journal/restore tools are pinned to this release and Wrangler version. Revalidate on any CLI, migration or schema change. Backup manifests use the existing bounded owner adapter; large future databases need a separate streaming/size review. Synthetic remote backups under `.local` are safe test artifacts; real production backups must remain in the private location above.

Checks passed: typecheck, **75 core tests** (including five migration-release tests), **two Chromium/WebKit Discovery Desk browser journeys**, and **three built-Worker tests**. Actual remote migration, failure, restore and recovery tests are separate evidence from those local suites. No live Google login or email delivery was performed for this migration task.

The resumed final review rechecked the saved command outcomes and all three artifact hashes, reran typecheck successfully, and repeated only the read-only production preflight. It again verified the authenticated account and pinned Wrangler version, matching 0001–0007 checksums, clean foreign keys, only 0008 pending, and no transport journal or mirror yet installed. The passing remote, core, browser and built-Worker suites above were retained rather than unnecessarily rerun. No production migration listing or metadata initialization was performed.

The two rehearsal databases are retained for owner inspection, consuming no scheduled work. Clean up only these recorded disposable names/UUIDs after approval, rechecking identity before deletion. Leave the two pre-existing account databases, production binding, assets, authentication, email settings, DNS and Cron untouched.
