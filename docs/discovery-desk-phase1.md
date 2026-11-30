# Discovery Desk — local Phase 1

The [final security, migration and release review](discovery-desk-release-review.md) records subsequent hardening, the latest source health, verification and the owner-gated backup/recovery plan. Its final-review results supersede the earlier source snapshot below.

Implemented against worktree HEAD `3ea2f2b4ad75077ecf7795b54f56519d1fe5042e`, newer than the brief's reported `1afa826`. This phase has **not** been committed, deployed or applied to production D1. No production configuration, DNS, email settings, source registry, Cron schedule, or icon asset was changed. No inference service or new framework is active.

## Try the local desk

Use PowerShell in the repository root. The pinned Node version supplies the current Morocco time-zone rules; the older host Node can have outdated ICU data.

```powershell
npx.cmd --yes --package=node@24.22.0 --call 'node scripts/preview-discovery.ts --replay'
```

Open **http://127.0.0.1:4194/admin/discovery**. Sign in as **Aya**, the explicitly designated local owner. Sami is a separate non-owner and receives HTTP 403. The preview loads no Google credentials or email environment file. It uses its own `.local/discovery-desk-replay` database, ignoring `OUAHAD_D1_PATH`; existing preview and production databases are untouched. Stop with Ctrl+C.

This preview runs the existing adapters against the recorded, real UCA and Hack Club responses in `test/fixtures`, without the manual fact overlay. It starts with four unverified candidates and zero public listings. A persistent store keeps subsequent owner decisions. Its banner identifies recorded local results; the other four sources remain unchecked. The displayed capture times are preserved, not presented as today's organizer verification.

To inspect the current official feeds locally instead, stop the replay preview and run:

```powershell
npx.cmd --yes --package=node@24.22.0 --call 'node scripts/preview-discovery.ts --live'
```

This uses a second, initially empty store, `.local/discovery-desk-live`. The owner **Run discovery** button checks the six configured sources through the existing runner. It never sends email or publishes. Network requests are made only in this mode, or the existing manual sync CLI. Do not run competing preview processes on port 4194.

## Architecture audit and reuse

| Existing component | Reuse and Phase 1 addition |
| --- | --- |
| Worker `src/sync-worker.ts` | Same fetch handler, D1 binding, assets and scheduled entry point. Adds optional admin routing. Source Cron remains `0 6 * * *`; email Cron remains `*/5 * * * *`. Neither handler's schedule or delivery behavior changes. |
| D1 migrations 0001–0007 | Existing editions, stages, revisions, source observations, monitoring, private identities/sessions and email queues remain intact. Additive migration 0008 supplies evidence versions and Desk decisions. |
| `src/sync.ts` | Same run IDs, source metrics, independent failures, two-minute leases and transaction fencing. Successful zero-result runs remain healthy; no success within 48 hours is stale. |
| `src/sources-automatic.ts` and source registry | Same six official adapters, keywords and manual verification overlay. No general crawler. Preserve Hack Club description as escaped source text, capped at 8,192 UTF-16 units, with truncation flag and hash of the full text. It does not establish eligibility. |
| Importer/normalizer and `catalog-write.ts` | Reuse stable source/external identity, normalization, fingerprints and revision SQL. Fetch times do not make identical normalized facts into proposals. Reviewed imports still propose drafts/changes. |
| Existing owner CLI | Still imports, reviews exact revisions, publishes, rejects and withdraws. Desk publication calls the same exact-revision decision function with an internal owner actor ID. The CLI's older candidate inventory remains raw evidence; Desk dispositions overlay it rather than deleting it. |
| Public catalog reads | Continue to read only approved revisions. Registration expires at query time even if sync fails. Unknown eligibility/status/deadlines remain unknown. Pending, rejected and withdrawn editions remain private. |
| Provider auth and private tracking | Reuse server-validated sessions and stable issuer/subject-backed internal user IDs. No email-derived administrator grant; no account migration or merge. Add explicit, default-disabled Desk owner allowlist. |
| Existing UI system | Shared layout, local Plus Jakarta Sans/Inter/IBM Plex Sans Arabic, Lucide SVGs, language switcher, date formatter and date/time controls. New CSS is scoped to Desk pages; public agenda and private account designs are preserved. |

Previously missing: an owner browser workspace, versioned original observations, actor-attributed browser decisions, per-fact review states, inbox lifecycle and a guarded manual control. These are now implemented. Missing broad coverage, article retrieval, inference, source-budget validation and operational alerts remain Phase 2 work.

## Evidence, candidates and the human gate

`source_evidence` continues to represent each source identity's latest observation. `discovery_evidence` retains immutable content versions with source URL and first-seen time; triggers capture updates from every existing importer. A repeated identical observation adds no version. Returning to previously observed content reuses its version. Migration backfill is a baseline of the retained observation, **not reconstructed historical evidence**.

Migration `0008_discovery_desk.sql` adds that evidence ledger, the inbox view, versioned dispositions/assessments, actor-attributed action history, transactional guards/identity claims and manual-command/gate tables. It adds a nullable actor reference to existing `owner_actions`; prior CLI decisions retain their original rows and null actor. Migrations 0001–0007 and their checksums are unchanged. No catalog fact, stage, private account or email-queue row is rewritten by this migration. The local preview applies it only to its own store.

The inbox combines current unverified observations (`e-…`) and non-superseded edition revisions (`r-…`). A source change against approved facts is reviewable; source text on a linked record can also require rechecking. Previous versions remain inspectable, but only current observations are used to detect current disagreements. The detail page shows the original attribution, retained text/JSON, check time, official/review URLs, distinct date fields, previous approved values, matches and actor history. RSS currently retains title/link facts; full article/PDF content is not fetched or archived.

The lifecycle is intentionally two-step:

1. Inspect raw evidence; defer, reject, mark a catalog duplicate, or attest to official evidence and **create a reviewed draft**. Original title and event URL are retained. Missing facts remain unknown. Each date has its own verification state; an unconfirmed extracted date stays in evidence but is omitted from the normalized draft. A conflicting date blocks draft creation. Known registration or Morocco eligibility needs the normalizer's supporting evidence notes.
2. Inspect that exact pending revision, then **publish** or reject it. Publication is an explicit owner action. An update cannot replace the approved snapshot without that action. Changes/removals of previously approved fields and current evidence disagreements require explicit acknowledgement. The previous values remain visible for comparison.

Named existing stages are never replaced by the flat intake editor. Use the existing structured manual importer to propose a complete multi-stage edition; inspect its documented stages and publish the exact revision in the Desk. No regional/national stage, competition-series relationship or geographic eligibility is inferred.

Deterministic matches use canonical official URL and normalized title, both against the catalog and up to 500 recent unlinked candidates. Matches are warnings, not merges. Same URL **and** title is conservatively held as a duplicate. Other catalog matches need explicit distinct-edition attestation and an evidence note. Marking a duplicate records its target without linking or erasing source evidence. Transactional identity claims prevent concurrent Desk approvals from producing duplicate editions. Exact-revision and review-version guards prevent concurrent decisions from publishing or auditing twice. Existing CLI imports still require editorial cross-source duplicate review; this phase does not retroactively merge old editions.

## Authorization, limits and failure behavior

The Worker integration is disabled by default. Future activation requires `DISCOVERY_DESK_ENABLED=true` and `DISCOVERY_OWNER_USER_IDS` containing explicitly approved stable `usr_…` internal IDs. Missing/invalid configuration gives 404, anonymous reads redirect to sign-in, non-owner reads/writes give 403, and anonymous writes give 401. The local script alone explicitly grants `dev-aya` in development. A demo ID cannot enable a production Desk. Google return handling allows only the Desk subtree in addition to existing private paths.

Every mutation revalidates the session/owner, same-origin request and existing CSRF token. Forms reuse the 32 KiB size limit, strict content type and duplicate/unknown-field rejection. Responses are private/no-store with a restrictive CSP. Source content is escaped text, never injected HTML. Only HTTP(S) evidence links without embedded credentials are rendered. Logs record a generic failure category, never a form body, cookie, secret or email code. Decisions record actor, note, timestamp, evidence assessments and exact edition/revision where applicable.

The local manual control has one shared 15-minute allowance, a two-minute lease, a stable request UUID and actor audit. Replaying the request returns the existing command; a competing request is refused. It calls the current runner, with its per-source leases and independent results. Fetches have at most three attempts, 8 seconds each, 250/500 ms backoff and 2 MiB response limits; permanent errors and invalid content are not repeatedly parsed. XML DTD/entity declarations are rejected. A failed feed does not delete data or cancel another feed's success. An interrupted runner loses its lease, appears abandoned and cannot commit stale writes. Command completion means the runner finished; inspect individual source outcomes for failures.

**The HTTP Run control is local-only.** Worker configuration intentionally never enables `manualRuns`: the existing all-source job's production CPU/query allowance has not been measured, so a browser button must not create a new production quota bypass. Desk inbox pages use a constant number of D1 queries (25 rows/page); source history is bounded and detail evidence shows current observations first, then recent history, within 40 entries. Evidence and audit retention in storage is append-only with no automatic purge. Full catalog matching still loads a catalog index; growing scale needs indexed matching and source-by-source execution. This is free-tier-conscious groundwork, not a claim that an autonomous agent fits every production allowance.

## Official source audit — 21 November 2026

A separate **live local** check used the existing runner and manual review overlay against isolated disposable D1. All six fetches succeeded on their first attempt. No remote D1 writes or publication occurred. The replay preview is a different, deterministic test of original unverified intake.

| Configured source | Coverage | Live local result |
| --- | --- | --- |
| [UCA Cité de l'innovation RSS](https://cim.uca.ma/feed/) | Moroccan university/innovation announcements | 2 reviewed draft records; no additional raw candidates |
| [Hack Club API](https://hackclub.com/api/v1/events) | Explicitly online jams/hackathons; international eligibility still needs organizer evidence | 2 reviewed draft records and 1 additional raw candidate |
| [GitHub gaming RSS](https://github.blog/open-source/gaming/feed/) | Game Off announcements, excluding results/winner posts | 3 raw candidates, no normalized drafts |
| [FST Fès RSS](https://fst-usmba.ac.ma/feed/) | Moroccan university announcements | Success, zero matching records |
| [HCP RSS](https://www.hcp.ma/xml/syndication.rss) | Official statistics/datathon announcements | Success, zero matching records |
| [Technopark RSS](https://www.technopark.ma/feed/) | Moroccan innovation ecosystem | Success, zero matching records |

The registry's existing Arabic/French/English keywords remain in use. Success proves the endpoint/parser worked at that check, not completeness or verified applications. Central HCP's feed can miss regional notices; universities/clubs often announce only through HTML, PDFs or social posts; rolling feeds can omit older calls. Hack Club's program window is not automatically a registration deadline or proof of Morocco access. RSS publication dates never become event dates. Structured manual intake and official verification remain necessary. No Devpost scraping, undocumented endpoint, paid source or unverified new adapter was added.

## Architecture and future AI boundaries

![Discovery Desk architecture](discovery-architecture.svg)

```mermaid
flowchart TD
  cron[Existing daily source Cron] --> runner[Existing fenced sync runner]
  local[Local owner Run: allowance + request ID] --> runner
  registry[Configured official RSS / APIs] --> runner
  runner --> evidence[D1 latest observations + immutable versions]
  runner --> drafts[Existing normalizer / pending revisions]
  evidence --> desk[Owner-only Discovery Desk]
  auth[Server session + internal owner ID + CSRF] --> desk
  desk -->|Reviewed intake: draft only| drafts
  drafts --> gate[Explicit exact-revision owner approval]
  desk --> gate
  gate --> approved[Approved D1 snapshot]
  approved --> public[Public read-only catalog]
  future[Future: retrieval / extraction / eligibility / multilingual drafts] -. OFF .-> evidence
  future -. review only .-> drafts
```

`src/discovery/contracts.ts` defines the small source-discovery, retrieval, extraction, eligibility, deduplication, multilingual-drafting and human-approval interfaces. Existing adapters and human review implement today's behavior; the future inference boundaries are unconnected. Any future machine assessment must reference retained evidence, preserve unknown/conflicting facts and produce review proposals, with no route around the human gate.

## Verification

```powershell
npm.cmd run typecheck
npx.cmd --yes --package=node@24.22.0 --call 'npm test'
npx.cmd --yes --package=node@24.22.0 --call 'node --test --test-concurrency=1 test/browser/*.test.ts'
npx.cmd --yes --package=node@24.22.0 --call 'npm run test:production'
```

New integration coverage uses real local D1: evidence versions, unknown dates, draft/public boundary, source updates and conflicts, reject/defer/duplicate decisions, stale/concurrent decisions, repeated/overlapping runs, independent source failure, owner/CSRF enforcement, fail-closed configuration, migration compatibility and inbox query bounds. Existing tests cover catalog visibility, Google/test-provider auth, private tracking/conflicts, email delivery/idempotency and scheduled handlers.

Final local results: typecheck passed; **59/59 core tests** passed (including 10 new Desk integration tests); **25 existing browser tests** passed; the **two new Desk browser tests** passed in Chromium and WebKit after correcting a locale font assertion and waiting for the completed same-URL publication navigation; **2/2 built-Worker tests** passed. The earlier full browser log retains those two initial assertion failures; the corrected Desk rerun is recorded separately. No live Google sign-in, production mutation or email delivery was performed for this phase.

Browser coverage exercises Chromium and Windows WebKit, EN/FR/AR, all four Desk pages at 320/360/375/390/430/1440 px, Arabic shaping/direction and Latin isolation, loaded approved fonts, keyboard activation/focus, form error retention, language/filter persistence and 200% root text enlargement. It demonstrates raw intake → draft (public 404) → explicit publication (public 200) in disposable D1, and refuses Sami. This is browser simulation, **not physical iPhone/Safari verification** or a full screen-reader audit.

Review screenshots and live-audit JSON are local artifacts under `.local/discovery-desk-qa/`; browser tests regenerate the screenshots. No invented production metrics or fictional demo listings are used in the preview. Synthetic records are confined to automated tests.

## Recommended Phase 2

1. Measure existing scheduled source execution on the actual Worker allowance. Bound work per source/invocation and support resumable runs before enabling any production manual control. Add monitoring alerts, abandoned-command recovery and explicit storage/retention limits.
2. Add indexed canonical URL/title matching beyond the current recent-inbox cap. Provide an evidence-backed owner flow to attach another source to an existing edition, distinguish repeated annual titles and explicitly link series/stages. Never merge automatically.
3. Add permitted official HTML/PDF retrieval with URL restrictions, response limits, original excerpts and content hashes. Expand universities/clubs/regional sources only after live adapter tests; retain manual imports for unsupported sources.
4. Decide extraction provider and budget, then connect the contracts with bounded calls and evidence-linked draft facts/translations. Evaluate AR/FR/EN extraction and false positives before activating inference. No provider decision or account is required for this Phase 1.
5. After owner review, plan migration 0008 and explicit production owner ID configuration, exercise backup/rollback and stage-preserving review, then separately authorize release. Production remains unchanged during this task.
