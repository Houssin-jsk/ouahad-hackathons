# Controlled verification integration

This release connects the tested Node verifier to the existing Discovery Desk. It does not authorize publication, AI or a recurring verifier. Existing Google sign-in, public catalog, email configuration and the daily discovery / five-minute reminder schedules are preserved.

## Execution boundary

The canonical manual entry point is the already registered `.github/workflows/external-collector-dry-run.yml`, with `verify=true`, `submit=true`, `limit=2`. Both verification and submission default off. Collection jobs exclude verification mode. Reusing the registered path avoids a bootstrap run, changing main or changing the collector's default behavior. The earlier standalone workflow sketch is not the production entry point.

The verification job requires the existing owner actor, `codex/external-intake-release`, a five-minute timeout, serialized concurrency and the `discovery-verification` environment. That environment requires the owner reviewer, disallows administrator bypass and accepts only this branch. `APPROVED_VERIFICATION_SHA` must match `GITHUB_SHA`; checkout uses that immutable revision without retaining its credential. Official actions are pinned to commit SHAs and Node to 24.22.0. There are no scheduled, push or pull-request triggers.

The sole dedicated secret is `VERIFICATION_RUNNER_SECRET`. It cannot authorize browser/admin actions, discovery intake, publication or access to private records. It is distinct from existing credentials; only its name appears in configuration. No Cloudflare, Google or Resend credentials belong in Actions. `VERIFICATION_RUNNER_ORIGIN` is the exact production HTTPS origin; `VERIFICATION_CANDIDATE_IDS` restricts the controlled run to existing public-source candidates `e-4` (Game Off 2026) and `e-15` (HCP Data-Territoires). No new candidates/events are manufactured.

HMAC binds the method, exact path, five-minute timestamp, request identity and body digest. Requests are capped at 24 KiB; assignments/results are strict-schema validated and rate limited. Claims and results are transaction fenced against concurrent owner/source changes. Receipt replay returns the existing result instead of creating another identity. Supporting evidence must follow the audited same-origin document chain; no provider attestation for automatic publication is generated.

The DNS fix from hosted evaluation commit `26ebb307c09b1cf233a3c796869a3eeb27450097` is included: public `192.0.66.2` is no longer incorrectly caught by a /16 exclusion. Private/reserved ranges and mixed DNS answers remain blocked, and checked DNS answers are pinned to TLS requests. Robots, request/byte/time budgets, no redirects and one transient retry remain enforced. Cross-origin registration platforms still require a separate source-access review; their links can be cited without fetching them.

All source retrieval/parsing stays in Node. The Worker validates bounded normalized evidence, rechecks policy v2 and stores only review recommendations. Raw organizer claims remain separate from computed current registration state. Unknown dates, Morocco eligibility and material participation conditions stay unverified. No policy requirement is relaxed by this release.

The one authorized hosted job executes the CLI and then repeats the same logical job with its original checkpoint and payload. The repeat must use zero source requests and return existing result receipts. Only aggregate counts/outcomes are uploaded for one day. Candidate exports, evidence payloads, source HTML, checkpoints and credentials are never artifacts or logs.

## Migration and release procedure

Use `scripts/prepare-verification-release.ts --database eee8ef16-7e86-474a-bc4f-c6a9c95c8989 --account d3403626f6382d917bac34c5281ce279`. It requires Wrangler 4.165.0, correct authorization, all ten canonical prerequisite checksums, frozen earlier journals/mirrors, expected schema and clean foreign keys. Only `0011_verification_runner.sql` goes in its byte-identical pack. Its separate `verification_wrangler_migrations` journal and single-file checksum mirror insert canonical history inside the Wrangler migration transaction. Old migration transports remain frozen.

0011 adds jobs, expiring claims, result receipts/history, rate counters and transaction guards. It never rebuilds existing tables, changes catalog/private facts or backfills notifications. Native D1 tests check preservation, atomic rollback, duplicate apply refusal, partial metadata rejection, matching ledgers and foreign keys. These are targeted local tests, not a repeat of the old remote failure experiments.

Follow the existing [migration/recovery runbook](discovery-migration-release.md) and [0010 operational precautions](publication-notifications-release.md):

1. Check exact account/D1, current Worker/bindings/schedules, production gates and prerequisite schema read-only. Verify the retained encrypted backup hashes and record a fresh Time Travel bookmark plus aggregate baseline; do not repeat remote restores or CPU experiments.
2. Commit/push only this reviewed integration. Check author attribution and exact remote SHA. Keep every other worktree/local research artifact intact.
3. Initialize only missing 0011 journal/mirror metadata, re-inspect, require exactly 0011 pending, then run pinned `wrangler d1 migrations apply ouahad-hackathons-production --remote --config <verified-pack>/wrangler.json`. Inspect both ledgers/schema before any retry after an uncertain acknowledgement.
4. Require zero pending migrations, matching checksums, zero FK violations and preservation of every pre-existing application-table digest. Explain normal concurrent activity if present; never alter rows to force a comparison.
5. Deploy the checked `cf` prebuilt/no-provision artifact tagged with the exact commit. Inherit existing secrets and upload only the dedicated verification secret using a private file outside Git; protect its retained copy with CurrentUser DPAPI and remove transient plaintext. Only the two new verification bindings are added.
6. Verify production configuration/authorization and public assets/locales; then dispatch exactly one small protected verification job and approve its owner environment gate. Record accepted results, provenance, timestamps, missing facts and exact replay counts.
7. Compare public/catalog/private/review/publication/email state and schedules against the immediate baseline. No automatic publication or publication notification may be created by verification. Owner manual-publication notifications stay enabled as previously approved, without sending a test email.

Recovery: prefer rolling Worker code back to the recorded previous version, retaining additive 0011 and concurrent user writes. Disable only the scoped API if necessary; do not change Cron expressions. Full D1 restoration requires a separate incident decision because it can lose private activity or restore provider-accepted/uncertain email state. Save an undo bookmark and reconcile delivery state before any such recovery. Never reset ledgers or replay DDL fragments.

## Activation state

Verification API and one manual submission are authorized. Auto-Publish must stay globally and per-source OFF, Emergency Stop ON, AI OFF. No new discovery or verification schedule is introduced. Existing owner email delivery stays as-is; this verifier invokes neither publication nor notification code. A successful verification recommendation is not owner approval or publication permission.

Actual release SHA, Worker version, migration status and hosted receipts are recorded in the final release handoff after execution; local tests alone do not establish production success.
