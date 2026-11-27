# Controlled external discovery intake

The existing Worker accepts bounded HMAC-authenticated evidence at `POST /api/discovery/intake`. Heavy collection stays in Node/GitHub Actions. No scheduled submission or AI inference is added. Candidate evidence cannot create editions, approve reviews, publish, withdraw, read private accounts or invoke owner actions.

## Release scope and verification

This release carries migration 0009, the intake/evidence writer, local preview and regression tests, and a protected explicit submission job. It excludes the experimental bounded/lightweight Worker discovery profiles and remote CPU experiments. Existing public UI, Google sign-in, email settings, resources and both Cron expressions are preserved. `public/icons` must match committed bytes, including newline-only placeholders on Windows.

Local validation passed: typecheck; 59 core/regression tests; four built-Worker tests; three Chrome/WebKit browser journeys. Tests cover HMAC/TTL/body limits, unsafe payloads, origin independence, no publication privilege, production rejection of recorded fixtures, durable replay, races, bounded retries, a lost acknowledgement, protection against owner-job collisions, source failures, existing private/catalog preservation and additive migration integrity. Migration 0009's new mirror transaction was also tested locally with rollback and repeat refusal. No prior remote CPU/restore experiments were repeated.

## Migration transport and recovery

Production remains `ouahad-hackathons-production`, UUID `eee8ef16-7e86-474a-bc4f-c6a9c95c8989`, account `d3403626f6382d917bac34c5281ce279`. Use pinned Wrangler **4.165.0** and the [validated release/recovery procedure](discovery-migration-release.md). Migration SQL files are unchanged.

The frozen 0008 pack and its checksum mirror accept **only 0008** and are intentionally not weakened. The same validated transport pattern now has a separate `external_wrangler_migrations` journal and `external_wrangler_checksum` trigger accepting **only 0009**. Wrangler's ledger INSERT and the canonical checksum INSERT occur in the same migration transaction. Initial metadata DDL is separately resumable after a strict inspection, as in the 0008 runbook. No earlier application history is fabricated.

`prepare-external-release.ts` is read-only remotely: it validates explicit account/UUID arguments, installed Wrangler authorization/version, all eight prerequisite checksums, 0008 transport definitions/history, clean foreign keys, and absence or complete application of 0009. It writes an exact one-migration local pack and refuses unexpected states. The manifest records canonical and byte hashes. The 0009 file byte hash used for this release is `9e9e1d3cd68a8510670c8a54f1edb5ac2d71ab224033906dc0ceb854989be519`.

```powershell
node scripts/prepare-external-release.ts --database eee8ef16-7e86-474a-bc4f-c6a9c95c8989 --account d3403626f6382d917bac34c5281ce279
# Inspect the returned config/pack and flags. Only after owner release authorization:
# wrangler d1 execute <verified database> --remote --file <pack>/journal.sql --config <pack>/wrangler.json --yes
# wrangler d1 execute <verified database> --remote --file <pack>/mirror.sql --config <pack>/wrangler.json --yes
# Repeat read-only inspection; require both flags, then:
# wrangler d1 migrations list <verified database> --remote --config <pack>/wrangler.json
# wrangler d1 migrations apply <verified database> --remote --config <pack>/wrangler.json
```

Before mutation, record the exact current Time Travel bookmark, Worker version and private/catalog hash baseline. The retained 22 November DPAPI-encrypted production backup was already restored remotely and verified; its encrypted raw artifact was decrypted/hash-checked again without printing rows. It predates later normal application activity and migration 0008, so it is a recovery capability, **not a current-state copy**. Current Time Travel and Wrangler's documented migration backup protect the present release point. A full restore is not an automatic code rollback and requires reconciling later private activity and provider-accepted emails. No new recovery database or restore experiment is required by this additive release.

Prefer code rollback with additive tables retained. Disable intake and revoke/rotate its secret for an intake incident. Preserve existing receipts/evidence. Never replay SQL fragments, edit checksums or restore queued-email state casually. Inspect history/schema before retrying an interrupted command. Stop on discrepancies.

## Authentication and source boundary

`DISCOVERY_INTAKE_ENABLED=true` and a valid dedicated secret are both required. All existing Google/owner/email secrets are inherited unchanged during deployment; only the new signing key is uploaded from a restricted owner/SYSTEM-only private file outside Git/OneDrive. The key is also retained encrypted with CurrentUser DPAPI. Never print it, put it in arguments, or include it in a workflow artifact.

The signature binds method/path, timestamp, logical batch ID and exact body hash. Five-minute timestamps, constant-time HMAC comparison, 16KiB streamed bodies, one candidate/request, 32 parts/source, 60 authenticated attempts/minute and 600/day are enforced. Durable digest receipts and one atomic persistence batch prevent replay duplication and partial evidence writes. Malformed/unauthorized requests cannot read candidates or private data; recorded fixtures cannot enter production. No submitted URL is fetched by the Worker. Approved registry URLs and provenance budgets are checked. Raw text is escaped in the existing owner Desk.

Positive registration and Morocco-eligibility claims are rejected by the current machine contract: both remain `unknown` until owner verification. Event dates remain separate; source titles saying registration is open do not attest to current status. Evidence from historical/closed events stays review material. The initial one-source HCP datathon is a genuine official lead, but its official article says applications closed 30 October 2026; deliverables and final dates in December do not make registration open. The index-only collector does not guess those absent fields.

## Manual workflow protections

The registered workflow path remains `external-collector-dry-run.yml`; no new trigger bootstrap is needed. Only `workflow_dispatch` exists, with `submit=false` by default. Five-minute standard Ubuntu jobs are serialized in one concurrency group. Official action SHAs, Node 24.22.0, lockfile installation with lifecycle scripts disabled and `contents: read` are retained.

Explicit submission additionally requires the exact `codex/external-intake-release` branch, owner GitHub actor ID `173981904`, owner triggering actor, and the protected `discovery-intake` environment. Its only deployment branch policy names this branch, required reviewer is the owner, and administrator bypass is disabled. Before checkout or installation, the job compares `GITHUB_SHA` with the owner-set environment variable `APPROVED_COLLECTOR_SHA`. Changes require an explicitly updated approved SHA; untrusted refs/PRs cannot reach the secret. The HMAC secret is injected only into the send step, after collection/validation, never into dependency installation or collection.

The controlled job collects only `hcp-tanger`. It sends the exact saved bundle once and intentionally repeats it once to verify durable replay; this is one logical collection/submission, not another discovery run. Only the sanitized public report is retained as an artifact for one day, excluding excerpts, raw responses, environment and credentials. No Cloudflare account token, D1 binding, Google credential or email key is available to GitHub.

For future owner runs: use Actions → External collector (manual review intake), select the exact release branch/revision, leave submit unchecked for collection only. For explicitly authorized submission, select submit and complete the environment review. No daily submission is configured. The existing catalog discovery/reminder schedules continue unchanged.

After submission, verify receipt/dedup counts and pending Inbox evidence; compare protected catalog/private table hashes, public results, bindings and Cron values against baseline. Anonymous Desk/API access must remain denied. An authorized owner browser confirmation is separate from D1/query smoke evidence and must not be claimed unless observed or confirmed by the owner.
