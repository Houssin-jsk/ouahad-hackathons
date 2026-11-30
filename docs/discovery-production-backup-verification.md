# Discovery Desk: production backup verified

This completes the actual-production-backup gate in [the migration release runbook](discovery-migration-release.md). Only production reads/export and restoration into a new isolated D1 were authorized and executed. Migration 0008, application deployment, owner activation, commits, pushes, DNS, authentication, email configuration, Cron and inference were not changed.

## Latest fresh verification — 22 November, 17:40 Morocco time

The owner requested another fresh backup, not a repeat of the rollback rehearsals. The earlier backup, recovery database and aggregate report were preserved. **GO to seek explicit approval for the next controlled production migration step; this is not permission to execute it or deploy.**

| Check | Latest result |
| --- | --- |
| Production target | Account `d3403626f6382d917bac34c5281ce279`, D1 `eee8ef16-7e86-474a-bc4f-c6a9c95c8989` |
| Fresh preflight | Wrangler 4.165.0; exact canonical 0001–0007 schema/checksums; only byte-identical 0008 pending; no transport journal/mirror; FK violations zero |
| Export | **2026-11-22 16:39:09.473–16:39:15.041 UTC**, **17:39:09–17:39:15 Morocco time** |
| Consistency | All production schema and table digests/counts matched before and after export, and again through final verification |
| Separate recovery target | `ouahad-production-recovery-20261122-467cf909` / **`75e6b61f-77d1-4522-97aa-1a8bfcdecbc7`** |
| Isolation | Created fresh; explicit name/account/UUID/config checked; empty before import; active versions of both account Workers checked and no recovery binding found |
| Verified restore time | **2026-11-22 16:40:59.735 UTC**, 17:40:59 Morocco time |
| Integrity | Every row count, column list and table digest across **29 application tables**, plus all **42 complete schema definitions**, matched the snapshot exactly; **0 FK violations** |
| Migration history | Restored seven original names/checksums, with only 0008 pending |
| Production Worker | Still `fcc8676a-4ff4-4533-82b1-6d898fc845d0`, 100% traffic, tag `3ea2f2b4ad75077ecf7795b54f56519d1fe5042e`; public homepage HTTP 200 |
| Free-tier resources | **6 D1 databases** total, below the documented limit of ten; no new Worker or paid service |

Matching counts include 7 editions, 8 catalog stages, 2 accounts, 2 provider identity mappings, 3 private entries, 3 private stage-progress rows, 6 sessions, 2 reminder-settings rows, 3 reminders and 5 email deliveries. All tables were compared, not just these examples. Since the earlier backup, the normal scheduled source job ran at **06:00:19.853 UTC**, bringing `sync_runs` from 4 to 5 and `sync_source_runs` from 24 to 30. No table changed across this new backup/restore observation window. No agent-triggered production SQL write, migration, discovery run or email send occurred.

The new owner-private directory is:

`C:\Users\ouaha\AppData\Local\Ouahad\PrivateBackups\2026-11-22T16-39-01-099Z-6f7eefc2`

It retains raw/prepared backups, three manifests and private Wrangler logs encrypted with CurrentUser DPAPI; the owner/SYSTEM-only ACL was rechecked. Encryption/decryption hashes passed, and no transient SQL files remain. Exact before/after recovery bookmarks are saved in its private report. Raw export: **83,117 bytes**, SHA-256 `10986a72a3eb7a3b97f3ccfe7a6bb565ca35eec6d8a0fc5b16c1a621b8955644`. Prepared artifact: **84,164 bytes**, SHA-256 `1607f93e774914372107bf1b002264a2ff49160937f6658bcf8257638d7c88e8`.

Latest aggregate evidence: `.local/production-backup-review/verified-report.json`. Previous aggregate evidence is preserved as `.local/production-backup-review/verified-report-2026-11-22T03-04-20-069Z.json`; both private backup directories and both unbound production recovery databases remain intact. No expensive failure/rollback tests were repeated and no application implementation was changed for this task.

The [exact release order](#exact-release-order--future-approval-required) and [recovery precautions](#recovery--future-separately-authorized-if-needed) below still apply. Remaining gates are explicit owner approval, the approved release commit/build and owner configuration, a fresh state/bookmark check immediately before mutation, and release-time authorization/functionality checks. If further private/source/email activity makes this backup stale, obtain a newer stable backup rather than assuming it covers those later writes. DPAPI remains profile-dependent; arrange an independently recoverable encrypted off-device copy. Do not attach either restored copy to a sender: it contains real sessions and delivery state. No production migration, deployment, commit/push, settings change or inference activation was performed.

## Earlier verification — 22 November, 04:04 Morocco time

**GO for owner approval of the controlled Phase 1 release.** The backup/restore gate is satisfied. Execution still requires explicit approval, an approved release commit/build, explicit Discovery Desk owner configuration and a fresh pre-execution state check. This report does not authorize that execution.

| Check | Verified result |
| --- | --- |
| Account | `d3403626f6382d917bac34c5281ce279` |
| Production D1 | `ouahad-hackathons-production` / `eee8ef16-7e86-474a-bc4f-c6a9c95c8989` |
| CLI | Wrangler **4.165.0**, authenticated to the validated account |
| Production history | Exact matching checksums for 0001–0007; only unchanged 0008 pending; journal/mirror absent |
| Schema | Exact canonical 0001–0007 schema after whitespace/`IF NOT EXISTS` normalization; no unexpected objects |
| Export interval | **2026-11-22 03:02:23.375–03:02:29.751 UTC**, 04:02:23–04:02:29 Morocco time |
| Consistency | All schema definitions and row hashes/counts identical before and after export; still identical at final verification |
| Recovery D1 | `ouahad-production-recovery-20261122-1b40c568` / `058a526a-ddf0-4de2-826e-5e227cc85d6b` |
| Destination safety | Freshly created, UUID/name/config verified, empty before import; active versions of both account Workers checked for bindings; no recovery binding |
| Restore completed/verified | **2026-11-22 03:04:20.069 UTC** |
| Restore equivalence | **29 application tables**, every table's columns/count/row digest, and all **42 schema definitions** (including indexes) match exactly |
| Foreign keys | **0 violations** in production and restored copy |
| Migration ledger on recovery | Exact original seven names/checksums; 0008 remains pending |
| Availability | Production homepage HTTP **200**, D1 reads successful |
| Worker version | `fcc8676a-4ff4-4533-82b1-6d898fc845d0`, 100% traffic, unchanged |
| Deployment | `d75d010f-6231-4b68-ad20-36d449266094`; tag/commit `3ea2f2b4ad75077ecf7795b54f56519d1fe5042e` |

Selected matching counts: 7 competitions, 7 editions, 7 revisions, 8 catalog stages, 11 source-evidence rows, 2 private users, 2 provider identity mappings, 3 private entries, 3 stage-progress rows, 6 sessions, 2 reminder-settings rows, 3 stage reminders and 5 email deliveries. Catalog counts include every publication state; they are not a claim that all seven editions are public. All remaining tables were also compared, including empty tables, source monitoring, quotas and delivery state. No individual private records, addresses, session values, codes or credentials were printed.

Earlier aggregate evidence: `.local/production-backup-review/verified-report-2026-11-22T03-04-20-069Z.json`. The owner-private `report.json` also records the exact before/after Time Travel bookmarks. Neither production Time Travel restoration nor migration listing/metadata initialization was performed. The prior remote rollback/failure/interruption tests were reused, not rerun.

## Backup storage and integrity

Owner-private directory, outside Git and OneDrive:

`C:\Users\ouaha\AppData\Local\Ouahad\PrivateBackups\2026-11-22T03-02-15-728Z-ee96cf60`

The raw complete export is 80,502 bytes; its schema-specific prepared restore copy is 81,542 bytes. SHA-256 of the decrypted original bytes:

- Raw: `6c2f3a13c4fec606e986b0c7be2658add7453c860ad1b16ecb57e4952a28b08d`
- Prepared: `5b0d96242546a674c842c7782176c05ee24b4f7bbee0ee8f9cfa503f74fa7c7b`

Both artifacts, all three manifests and the private Wrangler log are retained as **CurrentUser Windows DPAPI encrypted `.dpapi` files**. Every encrypted artifact was decrypted in memory and hash checked. The directory ACL permits only the current owner and SYSTEM; the child directory inherits that restricted ACL. Raw export bytes were preserved in the encrypted artifact; the separate prepared copy uses the previously validated parent-first/edition-heads-second/trigger-last procedure. Import ran with remote FK enforcement enabled. No transient `.sql` files remain.

EFS is unsupported on this machine; BitLocker status could not be verified without elevation. Thus no volume-encryption claim is made. Temporary export/import SQL existed only in the restricted directory during verification, then was removed with literal paths. Deletion is not a claim of forensic secure erasure. DPAPI recovery depends on the Windows account/profile and its recovery material. Arrange an independently recoverable encrypted off-device copy before retiring that profile; no portable password or new secret was generated or printed. The verified remote recovery copy and Cloudflare Time Travel provide additional recovery paths.

The recovery database contains real authentication and queued-email state. Keep it unbound, with no Worker, hostname, preview or scheduler. Do not use it for UI/sign-in/reminder smoke tests, which could act on copied state. At that earlier verification, five D1 databases existed in the account, below the documented Free limit of ten; the latest count is six as recorded above. No paid service or billing change was used. Retain it for release recovery, then arrange owner-approved cleanup by exact UUID; do not confuse it with production or the two synthetic rehearsal databases.

## Exact release order — future, approval required

1. Approve the intended diff and owner identity configuration. Then create the release commit and rerun typecheck/core/browser/built-Worker checks on that exact artifact. This verification made no application changes; saved results remain 75 core tests, two Discovery Desk Chromium/WebKit journeys and three built-Worker tests, with typecheck rerun during final review. Configure `DISCOVERY_DESK_ENABLED` and `DISCOVERY_OWNER_USER_IDS` explicitly for the approved release using stable internal IDs and the existing Google session architecture. Do not silently reuse a demo or email-owner identity. Keep production HTTP manual discovery off. Preserve both existing Cron expressions and all existing auth/mail configuration.

2. Repeat the read-only preflight. Verify the same account/production UUID, approved 0008 hash, unchanged prior history and current deployment. Use Node 24.22+ and pinned Wrangler:

   ```powershell
   $migrationPlan = npx.cmd --yes --package=node@24.22.0 --call 'node scripts/prepare-d1-release.ts --database eee8ef16-7e86-474a-bc4f-c6a9c95c8989 --account d3403626f6382d917bac34c5281ce279' | Out-String | ConvertFrom-Json
   $d1ReleaseDb = $migrationPlan.databaseName
   $wranglerReleaseConfig = $migrationPlan.config
   if ($migrationPlan.databaseId -ne 'eee8ef16-7e86-474a-bc4f-c6a9c95c8989') { throw 'Wrong target' }
   ```

3. Check backup freshness privately. Compare current schema/row hashes with this verified snapshot and record a fresh exact Time Travel bookmark and Worker version immediately before mutation. If data changed or the release is delayed, obtain a fresh timestamped export and repeat the stable before/after and isolated restore comparisons using the [backup procedure](discovery-migration-release.md#fresh-backup-and-proof-of-restore); do not presume this older copy covers later activity. Use unused filenames in the restricted location and encrypt retained artifacts. Do not overwrite this backup, guess a bookmark, stop Cron, or modify user records to make snapshots match. Export temporarily blocks D1 requests; coordinate the short interval between jobs and retry at a quiet time if legitimate writes prevent a stable snapshot.

4. Only after approval and freshness checks, initialize additive transport metadata and run the validated command. These commands have **not** been executed on production:

   ```powershell
   if (-not $migrationPlan.journalReady) {
     .\node_modules\.bin\wrangler.cmd d1 execute $d1ReleaseDb --remote --file (Join-Path $migrationPlan.folder 'journal.sql') --yes --config $wranglerReleaseConfig
     if ($LASTEXITCODE -ne 0) { throw 'Stop: journal setup failed' }
   }
   if (-not $migrationPlan.mirrorReady) {
     .\node_modules\.bin\wrangler.cmd d1 execute $d1ReleaseDb --remote --file (Join-Path $migrationPlan.folder 'mirror.sql') --yes --config $wranglerReleaseConfig
     if ($LASTEXITCODE -ne 0) { throw 'Stop: mirror setup failed' }
   }
   # Repeat read-only preflight: both readiness flags must now be true.
   .\node_modules\.bin\wrangler.cmd d1 migrations list $d1ReleaseDb --remote --config $wranglerReleaseConfig
   # Require exactly 0008 and owner confirmation before applying.
   .\node_modules\.bin\wrangler.cmd d1 migrations apply $d1ReleaseDb --remote --config $wranglerReleaseConfig
   ```

5. Before deployment, repeat preflight: all eight canonical checksums agree with the transport journal, no pending migrations, FK violations zero. Verify legacy-column data digests/counts against the just-approved baseline, evidence backfill, nullable historical actors, approved catalog heads and private data. Explain legitimate concurrent changes individually without printing private contents. Repeating apply must be a no-op. If interrupted, inspect schema and both ledgers before retrying; never replay SQL fragments or edit checksums.

6. Deploy only the approved, checked build through the existing path (`npm.cmd run build`, then `npm.cmd run deploy`, which uses `cf deploy --prebuilt --no-provision`). Record the resulting Worker version. Verify public catalog/assets/EN-FR-AR, private tracking/Google sessions, owner Desk access, non-owner and direct API denial, CSRF, draft-only approval/separate publication, hidden production outboxes and unchanged discovery/reminder schedules. Do not publish fabricated samples, send an email, or trigger a new production discovery run implicitly. Owner/non-owner production Desk browser checks remain release-time work.

## Recovery — future, separately authorized if needed

- A failed Wrangler migration rolls back that migration; earlier successful work remains. Inspect rather than editing ledger rows or dropping objects. The already-tested remote failure guarantees are specific to the pinned release transport.
- For an application defect, prefer code rollback with additive 0008 retained. The known previous version is `fcc8676a-4ff4-4533-82b1-6d898fc845d0`. After owner approval, a deployment selecting that version at 100% uses the installed `cf workers deployments create --strategy percentage --versions @<reviewed-json-file> --worker ouahad-hackathons` command. The reviewed file contains only `[{"version_id":"fcc8676a-4ff4-4533-82b1-6d898fc845d0","percentage":100}]`. Do not bypass deployment/secret compatibility checks; inspect current bindings/settings and preserve the existing schedules. Command help/schema were inspected; no rollback deployment was performed.
- Database corruption recovery requires separate incident approval and coordination of active writers/delivery. Preserve a current undo bookmark first. Then use the exact recorded pre-release bookmark with `wrangler d1 time-travel restore $d1ReleaseDb --bookmark <exact-verified-bookmark> --config $wranglerReleaseConfig --json`, targeting the verified production UUID. Free-plan retention is seven days. No production restore was attempted here.
- If Time Travel is unavailable, decrypt/hash-check the retained prepared artifact under the original Windows user into a restricted temporary path, restore into a **new empty unbound** recovery database, and repeat the full manifest comparison before any owner-authorized binding switch. Never reimport into the populated verified copy or production. The existing private `recovery-wrangler.json` identifies the verified copy, not an empty future restore destination.
- Any full-data rollback can lose post-backup private changes, restore old sessions/challenges and replay queued/provider-accepted mail. Reconcile user activity, consent, accepted/uncertain deliveries, provider idempotency retention and quotas before reopening writers/senders. Do not change verification flags to compensate or attach the restored queue to a sender merely to test recovery.

Remaining operational limits: this is a verified logical backup/restore, not a physical-storage integrity certificate. The backup is point-in-time, not a lock on future writes. Owner configuration, exact approved commit/build, final freshness checks, explicit execution approval and live production authorization/functionality smoke checks remain gates. No additional rollback rehearsal, AI feature or Phase 2 work is needed for this release.
