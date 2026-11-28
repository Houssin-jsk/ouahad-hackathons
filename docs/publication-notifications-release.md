# Controlled publication-notification release

28 November 2026. Release target: existing `ouahad-hackathons` Worker, account `d3403626f6382d917bac34c5281ce279`, D1 `eee8ef16-7e86-474a-bc4f-c6a9c95c8989`. No new service, source, AI call, coordinator or schedule.

**Owner-authorized activation, 28 November:** the owner confirmed receipt of the production `[TEST]` message in Gmail on iPhone, with correct rendering, and explicitly approved real manual-publication notifications. Enable only the deployment notification flag and the audited database notification opt-in. Retain global/per-source automatic publication off, emergency stop on, AI off and both existing schedules. Reuse the existing secrets and verified delivery address. Do not send another test or create an event for activation. The staged infrastructure-only deployment described below is historical; activation is separate from automatic publication.

## Activation boundaries

The first deployment ships infrastructure only: `AUTO_PUBLICATION_ENABLED=false`, `AI_EXTRACTION_ENABLED=false`, `OWNER_PUBLICATION_EMAIL_ENABLED=false`. Migration 0010 seeds global publication off, emergency stop on, notification opt-in off, and no source permissions. A successful manual publication atomically creates one durable intent per edition. Existing publications are not backfilled. Source approval/drafting alone creates no publication notice.

The signed-in owner may explicitly request one unmistakably labelled **[TEST]** message at `/admin/discovery/notification-test`. This creates only a delivery-test audit row and encrypted email queue item: no event, revision, publication or publication notification. Existing Google session, owner authorization, Origin and CSRF checks apply to every request. Both email and Desk owner allowlists must identify one matching internal user, whose matching delivery address has `mailbox-code` proof and a Google identity. Test requests are limited to one logical test/day; retries reuse the original command, message, language and provider idempotency key. Test authorization expires after one hour. Merely opening the page sends nothing. The production local outbox remains hidden.

**Do not request a live test without explicit owner authorization.** Provider acceptance is not proof of mailbox receipt. After the owner confirms receipt, enable only `OWNER_PUBLICATION_EMAIL_ENABLED` and the existing `notifications_enabled` setting. Leave automatic publication off globally, for all sources, and at the deployment layer; keep the emergency stop on and AI off. Do not change the public sign-in/email rollout or mailbox-verification flags.

The owner notification runner reuses the existing five-minute reminder invocation, processes at most one publication intent, and has its own two activation gates. The discovery Cron remains `0 6 * * *`; the reminder Cron remains `*/5 * * * *`. Existing reminder/code processing runs first. Codes retain priority and all mail shares the existing budgets, pacing and delivery lease.

## Delivery integrity

Publication commits before delivery. A failed/quota-deferred email cannot roll back publication. Intent uniqueness, stable encrypted queue identity, shared provider lease and the Resend idempotency key prevent ordinary replay/concurrent retry duplicates. Retries retain the originally queued payload even if templates/configuration change. Before send, recipient proof and current publication state are rechecked; withdrawal prevents new delivery attempts.

`queued`, `provider_accepted`, `failed` and `unknown` are distinct. A timeout may mean Resend accepted a message without the caller receiving acknowledgement. Reuse the same identity/payload within the bounded retry window; never create another message to bypass an uncertain outcome. After the retry limit/window, retain `unknown` for owner reconciliation in Resend. Mailbox receipt must be confirmed separately. Exactly-once mailbox delivery is not claimed.

## Migration and recovery

Use pinned Wrangler **4.165.0** and the established [migration/recovery procedure](discovery-migration-release.md), with the same [0009 recovery considerations](external-intake-release.md). No new staging, CPU, rollback or backup-restore experiment is needed.

`prepare-publication-release.ts` checks the exact account/UUID/CLI authorization, all nine prior canonical checksums, frozen 0008/0009 journals/mirrors, foreign keys and expected email-table definitions. It refuses partial/unknown schema. It creates a byte-identical pack containing **only 0010**, with a separate `publication_wrangler_migrations` journal and checksum mirror accepting only that file. The canonical history insertion is part of Wrangler's migration transaction. Existing release transports are not repurposed to accept later migrations.

0010 adds default-off infrastructure and a test audit table. It rebuilds email deliveries/reservations solely to add the publication kind, preserving every existing column and row. Local native-D1 tests cover exact ciphertext/retry/reservation preservation, migration failure rollback, successful application, both ledgers, repeat refusal and zero foreign-key violations. It never backfills historical notifications or changes private/catalog facts.

Release sequence:

1. Read-only preflight; confirm current Worker, bindings and the two existing schedules. Check the previously restored DPAPI backup artifacts still decrypt/hash-match. They are older recovery copies, not current-state backups.
2. Record a fresh exact production Time Travel bookmark and current application-table hashes/counts privately. Use Wrangler's documented migration backup/rollback; do not run the generic REST migration adapter. No new backup/restore rehearsal.
3. Prepare the one-migration pack:

```powershell
node scripts/prepare-publication-release.ts --database eee8ef16-7e86-474a-bc4f-c6a9c95c8989 --account d3403626f6382d917bac34c5281ce279
```

4. With release approval, initialize only missing journal/mirror metadata using the returned pack/config. Reinspect, require both ready, and confirm Wrangler lists only 0010. Run `wrangler d1 migrations apply ouahad-hackathons-production --remote --config <verified-pack>/wrangler.json`. Inspect schema and both ledgers before retrying any interrupted command.
5. Reinspect: no pending migration, all ten canonical checksums agree, no temporary `_v10` tables, foreign keys clean. Compare every old application-table digest against the immediate baseline (only the canonical ledger changes); explain concurrent normal activity without printing private records. Confirm automatic publication/global/source permissions remain off and no notification backfill occurred.
6. Deploy the checked `cf` prebuilt/no-provision artifact. Existing secrets are inherited; no key/recipient/auth/email/DNS/trigger changes. Verify public assets/locales, private and owner route denial, intake authorization and production outbox privacy. No fabricated event or implicit test email.
7. Stop for explicit live-test authorization. Confirm receipt before activating real manual-publication notifications. Report the exact resulting Worker version and activation state.

Prefer code rollback to the recorded prior Worker while retaining the additive schema. A full Time Travel/SQL restore is a separate incident decision: it can undo private activity and restore previously accepted/uncertain mail. Save an undo bookmark, coordinate writers, and reconcile provider delivery state before resuming. Never edit checksums, replay DDL fragments or reset D1 to force a release.

## Checks and next autonomous step

Typecheck, 38 targeted tests, five Chrome/WebKit Desk/automation/email browser tests, and four actual built-Worker tests pass. Physical-device and authenticated production owner smoke checks require separate observation/owner confirmation. Local mocked responses are not live Resend verification.

Autonomous verification remains unactivated. The next separately approved step is to provision a dedicated verifier HMAC secret in the Worker and protected collector environment, approve that exact verifier revision and explicit verification-envelope transport, and run a bounded **verification-only** manual job into owner review. Do not enable automatic publication, choose new sources or add scheduling as a side effect. No real opportunity has yet passed all automatic gates; unresolved material facts stay blocked under policy v2.
