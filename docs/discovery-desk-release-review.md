# Discovery Desk Phase 1 — release review

**Subsequent resolution:** the [validated Wrangler migration path](discovery-migration-release.md) supersedes this review's remote-transport NO-GO. Its remote staging tests establish the selected migration/rollback path and verified backup restoration. The original findings below remain historical evidence; no guarantee for arbitrary REST batches is inferred.

Review date: 21 November 2026. Base worktree HEAD: `3ea2f2b4ad75077ecf7795b54f56519d1fe5042e`. The Phase 1 implementation and these fixes remain uncommitted. This review did not deploy, apply a production migration, export private production records, send email, change DNS/configuration/schedules, or activate inference.

**Recommendation: NO-GO for production activation now.** The local code and Worker-binding migration tests pass, but the existing remote migration transport's rollback contract is not established by the reviewed evidence. Resolve that blocker, prepare the recovery anchor/backup and explicit owner bindings, then obtain owner release approval. Keep production HTTP discovery runs disabled. No new version is live; Phase 2, inference and autonomous publication remain out of scope.

## Findings and fixes

| Finding | Impact | Resolution and evidence |
| --- | --- | --- |
| Source/catalog changes between a review read and its D1 commit | A stale raw candidate could create a draft after its source changed. | Capture a catalog/evidence snapshot before reading; compare it inside the same mutation transaction. A raced commit returns 409 and rolls back its draft, source link, claim and audit. Reproduced before fixing. |
| An old browser acknowledgement could cover newly changed source evidence | A pending revision could be published using an acknowledgement from before the new evidence. | Every review form carries a SHA-256 review tag; the server compares it to the current snapshot. The SQL transaction also checks the full snapshot. Missing/stale tags fail closed. A 409 retains edits but clears evidence attestations, requiring fresh confirmation. Reproduced before fixing. |
| Automatic feed redirects had no origin boundary | A configured official endpoint could redirect the downloader to another origin, including an internal address. | Fetch redirects manually; allow at most three same-origin redirects per attempt, without embedded credentials. Refuse cross-origin/downgrade/malformed redirects without retrying them. The 8-second timeout spans the whole attempt, including redirects and body reading. Candidate/evidence URLs are never fetched by the Desk. |
| Malformed raw dates could break review pages; malformed links could disrupt matching | Untrusted evidence could make its page or other queue entries unavailable. | Invalid source dates are displayed as escaped original text and never prefilled as invented dates. Bad date zones cannot crash the controls. URL matching skips malformed URLs; only HTTP(S) links without credentials are rendered. Normalization still rejects invalid drafts. |
| Historical evidence could displace a still-current source from the 40-row detail window | A disagreement with that current source could be missed. | Prioritize current observations, then recent history. A regression retains an old current source alongside 44 newer historical versions of another source. |
| Confirmation could be transferred from a corrected value to the different original source value | An original extracted deadline could be labeled confirmed although the owner verified a different deadline. Raw `review` metadata could also label itself verified. | Confirmation applies only to the exact assessed value and never masks a conflict. Raw metadata cannot attest to itself; normalized revisions and explicit owner assessments establish confirmation. Tested with a corrected deadline and forged raw review metadata. |

No authorization bypass was found in the tested routes. This is a scoped code/runtime review, not a claim of independent penetration testing.

## Security boundaries verified

- All `/admin/discovery` paths enter the same server-side guard **before any discovery query**. That includes direct GET, HEAD, POST, PUT and DELETE requests, candidate/evidence pages, source/run history and mutation paths. No separate unguarded admin API exists. Non-owner request tests assert zero discovery queries, not merely a hidden button or a status code.
- Reuse existing Google/provider sessions and internal issuer/subject-backed user IDs. Owner access comes only from `DISCOVERY_OWNER_USER_IDS`, never a display name, matching email, request parameter or email-owner allowlist. Missing Desk configuration gives 404; anonymous reads redirect to sign-in; anonymous writes give 401; non-owners give 403. Production cannot enable demo-owner fallback.
- Every mutation validates the session, owner, same-origin header, CSRF token, allowed form fields and content type. Duplicate keys are refused and the existing 32 KiB body cap is preserved. Forged, expired, wrong-realm and ambiguous duplicate cookies are refused. Production cookies remain `__Host-…; Secure; HttpOnly; SameSite=Lax`.
- No owner action accepts an arbitrary retrieval URL or source registry from a request. Only the existing configured adapters can fetch. Dangerous source links are omitted; source text/JSON/titles/notes remain escaped real text. A restrictive CSP, private/no-store caching and same-origin referrer policy remain in place. Browser tests execute hostile markup as text, including in Arabic RTL, and confirm no script execution or `javascript:` anchor.
- Review actions and publications record the correct internal actor, server timestamp and note. Version checks, identity claims and the new state fence are in the same D1 batch as the write and audit. Injected mid-operation failures leave no partial draft, claim, source association or decision. Concurrent approvals/publications produce one winning decision.
- Raw intake approval creates a **nonpublic draft**. Publication is a second explicit request naming the exact pending revision. Unknown dates, registration and Morocco eligibility stay unknown. Closed applications stay archived even when event dates are upcoming. New source observations and failed feeds cannot overwrite an approved public snapshot.

The conservative state fence covers all current catalog heads and source-evidence identities. Fetch timestamps and private/account data are excluded. An unrelated catalog/source content update can therefore require a review reload; this is intentional Phase 1 safety. The browser sends only a 64-character digest, not the internal snapshot. Full snapshot comparison remains server-side and parameterized.

## Production schema preflight — read-only evidence

Using the existing `cf`-backed owner adapter, read only migration metadata, `sqlite_master`, `PRAGMA foreign_key_check` and latest public-source monitoring rows. No private row values, session tokens, credentials or email codes were selected.

The production database `eee8ef16-7e86-474a-bc4f-c6a9c95c8989` has migrations **0001–0007**, with all seven normalized file checksums matching this worktree. Migration 0008 is unapplied. The foreign-key check returned **zero violations**. The schema metadata has 43 objects, including the provider/session, private progress, reminder and transactional-delivery tables assumed by 0008. The local audit artifact is `.local/discovery-production-schema.json`; it is not a production backup.

## Migration readiness

Migration `0008_discovery_desk.sql` was not changed during this final review. No additional migration is required for the fixes. It adds evidence/history/review/guard/claim/manual-command objects and a nullable actor foreign key on `owner_actions`. No existing event, stage, user, session, identity, private entry, verification proof or queued delivery is rewritten. Existing CLI audit rows keep null actors. The new writer requires 0008, so migrate **before** releasing the new Worker.

The populated local upgrade test reconstructs 0001–0007 and imports the ten real Phase 1 records. It publishes two using the pre-0008 SQL shape, creates two synthetic provider accounts, an identity mapping, session, private accepted stages, waiting reminders, a queued encrypted-payload sentinel and a budget reservation. It snapshots every application table's legacy columns. An injected migration failure rolls back the new schema and checksum. A clean retry applies only 0008; the next run applies nothing; every legacy row matches its snapshot. Foreign-key checks pass, nullable audit actors are preserved and evidence backfill counts match. D1 does not expose the SQLite physical `integrity_check` pragma through this binding, so no physical-storage integrity result is claimed.

Primary keys/unique constraints protect evidence versions, candidate dispositions, identity claims and command IDs. The source/external-ID evidence index and candidate audit index support the Desk lookups; existing source-to-edition and publication indexes remain. Current observations are retained before filling the bounded history window. No automatic deletion/retention task was added.

Use the repository's checksum-tracked **`catalog_migrations`** logic. Do not switch to the default `d1_migrations` ledger or blindly replay SQL files. The application runner is repeat-safe; the raw 0008 DDL intentionally refuses a second untracked application. Use one migration operator at a time. Cloudflare documents [Worker-binding D1 batch transaction rollback](https://developers.cloudflare.com/d1/worker-api/d1-database/); the local failure tests exercise that property through real local bindings.

### Blocking distinction: remote migration transport

`openRemoteD1().batch()` sends `cf d1 query --batch` to the REST `/query` endpoint. It does **not** call the Worker binding tested above. The [REST reference](https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/query/) describes the batch request shape; this review did not establish an explicit remote DDL/DML rollback contract equivalent to `D1Database.batch()`. A [still-open clarification request](https://github.com/cloudflare/developer-platform/issues/79) discusses the same distinction; that community question is not provider confirmation or proof of a runtime defect.

No production failure probe was run because it would require writes. No new hosted probe database or migration endpoint was provisioned. The remote adapter's inaccurate unconditional atomicity comment was corrected; its behavior and existing owner commands are otherwise unchanged. Do **not** claim that the local rollback fixture certifies the REST transport, or run 0008 through it as an approved safe release yet.

Unblock with either an authoritative Cloudflare guarantee for the exact REST batch transport or an owner-approved migration execution path using the documented Worker binding transaction, preserving the same checksum ledger and exercising its rollback before production use. A temporary public SQL endpoint or generic admin SQL executor is not an acceptable substitute. This is a release-safety gate, not Phase 2 or AI work.

## Sources: historical success versus current health

The earlier Phase 1 audit had six successful sources. A fresh final-review live check ran in disposable **local** D1 with the hardened downloader:

| Source | Final-review live local result | Latest production run, read-only at review |
| --- | --- | --- |
| UCA Cité de l'innovation | Failed after 3 timed-out attempts | HTTP 520 failure at the existing 06:00 UTC run |
| Hack Club API | Success, 1 attempt; 2 reviewed drafts + 1 raw candidate | Success |
| GitHub Gaming RSS | Success, 1 attempt; 3 raw candidates | Success |
| FST Fès RSS | Success, 1 attempt; zero matching discoveries | Success |
| HCP RSS | Success, 2 attempts; zero matching discoveries | Success |
| Technopark RSS | Success, 2 attempts; zero matching discoveries | Success |

These results are separate from the recorded UCA/Hack Club preview. That preview remains prominently labeled as a replay, with original capture times; other sources are unchecked there. A successful zero-result run is healthy. Failed/abandoned runs and stale sources remain distinct; failures retain prior evidence, approved data and last success. The UCA outage is an organizer/CDN availability issue, not treated as an empty successful feed. Its timeout diagnostics now include the configured URL and per-attempt limit. No source was added, disabled, scraped or silently declared reliable.

Transient network/408/429/5xx errors have at most three attempts with 250/500 ms backoff and 8 seconds per attempt. Responses remain capped at 2 MiB. At most three same-origin redirect hops are allowed within an attempt. Permanent errors, disallowed redirects and invalid content do not retry indefinitely. Sources retain independent leases and transaction fencing. Local manual requests share a 15-minute allowance, stable command ID and concurrency guard; replaying a command cannot start another job. The Worker never enables HTTP manual discovery in this release. Existing source and reminder Cron definitions are unchanged.

## Release procedure — not executed

1. Obtain owner approval of this review and intended diff. Preserve unrelated local work; commit/push only after that approval. Record the approved SHA and the current deployed Worker version for rollback. Do not assume worktree HEAD proves which version is live.
2. Recheck the target account/database and shell overrides (`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_PROFILE`) by their presence and intended profile; never print their values or paste credentials. `OUAHAD_D1_PATH` affects local stores; explicit `--remote <UUID>` selects the remote owner adapter and ignores it. Do not load a demo/email-development env file into the deploy process.
3. Repeat read-only migration/checksum, foreign-key and source-health checks. Confirm only 0008 is pending and there are no unexpected schema differences. Save aggregate baseline counts for editions, approved heads, stages, private entries, sessions and deliveries in an owner-only manifest; select no private contents into chat/logs.
4. Immediately before migration, retrieve and securely record a fresh Time Travel bookmark and UTC time for the **explicit production UUID**. Confirm recovery availability/retention in the account. [Time Travel is always on; current documentation gives 7 days on Free and 30 on Paid](https://developers.cloudflare.com/d1/reference/time-travel/). A bookmark is the required point-in-time recovery anchor; it is not an independent downloadable backup.

```powershell
# Future approved release only — none of these remote operations ran during this review.
$productionD1 = 'eee8ef16-7e86-474a-bc4f-c6a9c95c8989'
.\node_modules\.bin\cf.cmd d1 time-travel get-bookmark $productionD1
```

5. For an independent backup, export full SQL to an encrypted, owner-controlled location **outside this worktree and OneDrive/public artifact directories**, verify its SHA-256 and rehearse reading/restoring it in an isolated target before relying on it. Cloudflare's documented fallback is `npx.cmd wrangler d1 export ouahad-hackathons-production --remote --output=<private-backup-path>`, with separately verified Wrangler account access; `cf` and Wrangler logins are not interchangeable. Do not provision a new hosted database in this task. Export [blocks other D1 requests while running](https://developers.cloudflare.com/d1/best-practices/import-export-data/), so coordinate an owner-approved brief maintenance window. Do not emit or attach the dump: it contains private records and authentication/delivery state. No export was performed here.
6. **First resolve the remote-transport blocker above.** Then keep the Desk disabled while applying 0008 using the verified transactional execution path and existing checksum logic. The old Worker remains compatible with additive tables/nullable columns. Check the returned applied list, migration checksum, foreign keys, baseline counts, evidence-backfill count, and public approved IDs immediately afterwards. A second migration invocation must return an empty applied list.

```powershell
# BLOCKED: existing command, not certified for release by the local binding tests.
# Use only after its REST transaction contract is established, plus backup and owner approval:
node src/cli.ts migrate --remote $productionD1
```

7. Configure `DISCOVERY_DESK_ENABLED` and a dedicated `DISCOVERY_OWNER_USER_IDS` binding containing the explicitly approved **internal provider user ID(s)**, verified privately by the operator. Do not derive roles from email, reuse an email allowlist implicitly, paste IDs/tokens into chat, or enable `dev-aya`. Declare the intended bindings in the approved Cloudflare config so future deploys preserve them. Keep `manualRuns` unavailable in the Worker; no new secret, auth system or scheduled job is needed. Current configuration remains unchanged until approval.
8. Rerun the checks below on the exact approved SHA, build using the existing `cf build` path, then deploy the verified artifact with the existing prebuilt/no-provision deploy command. Do not touch DNS, data imports/seeds, Google or email settings, or either Cron definition. Record the deployed version.
9. Verify public agenda/archive/details/assets and EN/FR/AR; complete a real owner Google login to the Desk and a non-owner denial. Confirm production manual Run is unavailable and local outboxes stay hidden. Initially inspect existing candidates read-only. Any real approve/reject/publish test is a separate deliberate owner action, not a hidden smoke-test mutation. Monitor errors and the next existing source run without manually scheduling an extra job.

## Recovery procedure — not executed

- **Failed migration batch:** stop the release; keep the old Worker. Worker-binding batch/checksum rollback was tested locally; do not assume an unverified REST failure rolled back. Recheck schema, checksum and counts read-only, determine whether anything partially applied, and retry only after understanding the failure and using the verified transport. Do not drop tables, edit applied checksums or rerun individual fragments.
- **New Worker fault after successful migration:** first disable the Desk or roll back to the recorded prior Worker artifact/version, preserving Google/email/schedule bindings. Leave additive 0008 objects in D1. This avoids losing concurrent private writes and does not require a database restore. Source-evidence triggers remain compatible with old source UPSERTs. Reverify public/private access and source health.
- **Confirmed data corruption:** restore is an owner-authorized incident action, not normal code rollback. Record a fresh bookmark of the current damaged state before any restore, retain incident evidence, establish a maintenance window and quiesce writers/reminder delivery. Use `cf d1 time-travel restore <explicit-UUID> --bookmark <verified-pre-migration-bookmark>` only after verifying the target and retained bookmark. This restores the **whole database**, including private accounts, sessions and email queues; it can lose changes after the bookmark and replay already-delivered mail. Reconcile delivery/provider state and post-bookmark user activity before reopening writers/senders. Never manually change verification proofs to compensate. Record the restore's undo bookmark, then rerun schema, FK, public visibility and account-isolation checks. No remote restore or recovery drill was executed in this task.

## Tests and review artifacts

Final results: **typecheck passed; 70/70 core tests, 27/27 full browser tests and 3/3 built-Worker tests passed**. After the last fact-label hardening, the affected **11/11 security/migration tests** and **2/2 Chromium/WebKit Desk journeys** were rerun successfully, and the Worker was rebuilt and its three tests passed again. Earlier intentionally failing reproduction logs were retained separately; they are not the final check results. No test sent live email or used a live Google callback.

```powershell
npm.cmd run typecheck
npx.cmd --yes --package=node@24.22.0 --call 'npm test'
npx.cmd --yes --package=node@24.22.0 --call 'node --test --test-concurrency=1 test/browser/*.test.ts'
npx.cmd --yes --package=node@24.22.0 --call 'npm run test:production'
# Focused security/migration regressions:
npx.cmd --yes --package=node@24.22.0 --call 'node --test test/discovery-security.test.ts'
```

Core tests cover the candidate lifecycle, exact-value verification, unknown/confirmed/conflicting dates, closed-but-upcoming events, unknown international eligibility, duplicate warnings/claims, source failures/retries, denied direct requests, session/CSRF attacks, stale/concurrent actions and transaction rollback. A representative migration test checks every retained application row. The built Worker test exercises the actual compiled HTTP guard and two-step publication in local workerd/D1, with synthetic server-validated provider sessions; it is not a live Google login.

Browser coverage includes EN/FR/AR, 320/360/375/390/430/1440 px, 200% root text enlargement, loaded approved fonts, mixed-direction titles/URLs, keyboard focus/activation, 44 px major action targets, form error retention, language/filter persistence, hostile source text and renewed attestation after a stale submission. Full existing public/private, authentication, email and responsive journeys are included. Browser screenshots are under `.local/discovery-desk-qa/Chrome`; test logs are `.local/discovery-final-{core,browser,built,security,desk-browser}.log`.

## Remaining risks and release gates

- UCA is currently unreliable; preserve its failure rather than claim complete coverage. Monitoring makes the outage visible but does not repair the organizer's CDN/feed.
- The remote migration transport's atomicity remains the blocking release uncertainty described above. No remote write test or provider guarantee is claimed. Local migration readiness is not remote migration certification.
- The full catalog/evidence state fence and matching index are intentionally conservative. They can require unrelated review reloads and scan growing metadata. The controlled owner release is not a high-volume load certification; production CPU/query profiling and indexed/resumable discovery remain deferred. Production HTTP manual discovery stays off.
- Stored evidence/audits have no automatic retention cleanup; history display is bounded and recent unlinked-candidate matching caps at 500. Official repeated titles/URLs and multi-stage editing still need structured manual handling. No automatic merge or stage inference was introduced.
- Physical iPhone/Safari, assistive screen-reader operation, a live owner/non-owner production Desk login and a production restore drill remain unverified. Windows Chromium/Edge/WebKit simulation and server tests are explicitly separate evidence.
- Operational gates still required before release: owner approval, exact approved SHA, recorded current Worker version, verified recovery bookmark/backup, explicit internal owner bindings, migration verification, and the controlled production smoke checks. No permission to execute those steps is inferred from this review.
