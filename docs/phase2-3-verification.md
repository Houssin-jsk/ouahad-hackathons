# Phase 2.3 — Autonomous verification runner, local owner review

Historical local implementation report. The subsequent [controlled production integration](verification-production-release.md) uses the tested hosted DNS correction and the registered collector workflow's explicit verification mode; the original standalone workflow sketch below is not the production entry point. The earlier GitHub DNS failure below was subsequently confirmed to be an overly broad /16 classifier, not a private DNS response.

The working path is **Node CLI → scoped authenticated API → native local D1 → owner Discovery Desk**. It reuses the existing document extractor, transport/access rules, evidence tables, matching logic and publication policy v2. It does not invoke publication or notification code. All work is uncommitted on the existing worktree, based on `cc4759b`. No production access/migration, deployment, push, schedule, source-registry expansion, live email or model call was performed.

## Components and behavior

- `src/verification-cli.ts` / `npm run discovery:verify`: defaults to collection/evaluation without result submission. `--submit` records verification only. A dry run still claims bounded work, so it consumes a dispatch allowance. It never has approval/publication authority.
- `.github/workflows/verification-runner.yml`: separate `workflow_dispatch` only, `submit=false`, standard Ubuntu runner, five-minute timeout, pinned Node 24.22.0 and immutable official action SHAs, `contents: read`, serialized concurrency, exact approved SHA/branch/owner actor and a protected `discovery-verification` environment. Dependencies install with lifecycle scripts disabled; the dedicated secret is provided only to the runner step. Only an aggregate report is uploaded for one day, never full evidence, checkpoints, headers, credentials or private data. **This new workflow has not run on GitHub.**
- `POST /api/discovery/verification/claim`: assigns up to four current pending/deferred source candidates. It excludes private entries, catalog revisions, approved/rejected/duplicate review states and candidates already attached to editions. Only allowlisted public-source identity fields, a source-payload fingerprint, review version and a duplicate boolean leave the API. Owner notes, assessments, accounts, sessions, delivery settings and review actors never leave it. Least-recently-verified candidates are selected first; expired claims become eligible again. Optional bounded candidate IDs support controlled evaluation without broadening the export.
- `POST /api/discovery/verification/results`: one candidate per request. Revalidates assignment, current source fingerprint, review version, lease, permitted document chain, document bounds/freshness and resource counters. The Worker re-extracts bounded textual/structured claims and applies policy v2; it never retrieves or parses source HTML. Supporting documents remain evidence, not permission to publish. It recalculates duplicates against current candidates/catalog, including the extracted application URL.
- Local migration **0011** adds assignment jobs, expiring claims, unique result receipts/history, limits and transaction guards. Existing evidence uses `automation_documents` / `automation_verifications`. No earlier migration bytes change. Frozen release tools still reject unreviewed migration sets; the historical 0010 test pack explicitly selects its historical files rather than allowing 0011 into an old production transport.
- Candidate details show last verification, outcome, source claims/citations, missing facts, separate application/event/submission dates, precision, current registration classification, Morocco eligibility, audience/fees, conflicts, duplicate warnings, evidence hashes and history. `/admin/discovery/verification` lists recent checks. New views retain the existing server owner/session protection and EN/FR/AR/RTL. Verification status is separate from owner review state: a recommendation does not approve a candidate or draft.

### Deterministic decision loop

Inspect candidate → fetch audited primary page → extract and assess missing facts → follow permitted official application/rules links → cross-check → stop when complete, contradictory, closed/historical, inaccessible or bounded out. Linked rules must be inspected before a positive recommendation; unapproved/unvisited material links block it. Conflicting scalar fields, audience rules and fees are retained. Initial free registration cannot erase later-round costs. An application link, HTTP 200 or future event never implies open registration. Unknown dates, submission cutoffs and Morocco eligibility stay unknown. Online international participation needs affirmative Morocco eligibility.

The raw organizer claim is preserved separately from the current registration classification. A past explicit application cutoff is closed; a finished event with only an old opening headline is unverified. Date-only final-day behavior uses the unchanged policy-v2 uncertainty/fresh-evidence rules. The UI does not renew evidence merely by displaying it.

`facts-verified` means the deterministic **review recommendation** has the required supported facts. It never means published or allowed to auto-publish. Results always retain publication blockers. Runner documents are deliberately **unsigned for publication**: no verifier-attestation key is handed to this runner or silently derived from intake credentials. Future publication-trust integration of multi-document evidence requires its own explicit review. The optional extractor boundary currently accepts only the deterministic implementation; there is no model SDK/provider, inference credential, confidence shortcut or AI request.

## Security, bounds and recovery

The new API requires `VERIFICATION_RUNNER_ENABLED=true` and a dedicated random 32-byte hexadecimal `VERIFICATION_RUNNER_SECRET`; otherwise it returns 404. Reusing the discovery-intake or publication-verifier secret is rejected. HMAC binds the protocol, method, exact path, five-minute timestamp, request identity and exact body digest. It is independent of browser Origin; cookies cannot authorize it, and its credential cannot authorize owner/admin actions. Schemas are strict, responses are `no-store`, incoming bodies are streamed and capped at **24 KiB**. Per-document envelopes are bounded separately. Client attestations and client-supplied application checks are rejected; checks come from actual submitted document URLs/status evidence.

| Limit | Value |
| --- | --- |
| Candidates / logical job | 4 |
| Documents / candidate | 3 |
| Origins / candidate | 1 audited HTTPS origin |
| Source request attempts / candidate | 6, including robots and retries |
| Source request attempts / origin / job | 6 |
| Source request attempts / job | 24 |
| Source response | 256 KiB, streamed; robots 32 KiB |
| Redirects | 0 |
| Transient retries | 1 |
| Candidate / total runner wall budget | 45 / 180 seconds; source/API timeouts inherit remaining time |
| Source request timeout / spacing | 8 seconds / at least 1 second per origin |
| Assignment lease | 10 minutes |
| New dispatches | At most one/hour and six/day |
| Authenticated API attempts | 40/minute, 240/day; exact receipt replays still count |

Node pins validated public DNS answers to the TLS request. Private/reserved IPv4/IPv6, mapped/private destinations, unapproved origins, credentials, ports and redirects are refused. No browser cookies or API credentials go to sources. Robots restrictions and 403/429 responses are respected. Unsupported encodings fail closed; the pinned HTTPS adapter requests identity encoding. Network failures have sanitized codes such as `DNS_PRIVATE`, `ROBOTS_DENIED`, `TIMEOUT` and `HTTP_403`, without dumping raw errors or credentials.

Assignment/receipt/guard mutations are native D1 batches. Concurrent claims serialize, conflicting payload reuse fails, and source/owner changes fence result writes. Verification never changes owner review state or approved snapshots. Original evidence/history remains. Failed sources record Needs review and do not prevent independent assigned candidates from being checked. A 400/409 result rejection is reported as unaccepted and does not block other candidates; authentication, quota and server failures still halt for safe recovery. Result expansion is bounded to 60 KiB before persistence. A lost acknowledgement reuses the same immutable result/checkpoint; checkpoints are written atomically **before** submission. The same logical job can resume within its lease without refetching completed candidates. After lease expiry, start a new job when cooldown permits; do not bypass rate limits or reset the database.

## Real evaluation

Source records came from actual GitHub collector run **46034666254**. One live verification run used the real CLI and protected local HTTP server against four of those records. Full public-source evidence/metrics are summarized in `data/verification-runner-evaluation.json`; detailed local receipts/checkpoints are under `.local/verification/real-verification-1795909128154/`. No production records or credentials were copied.

| Case and official source | Actual outcome |
| --- | --- |
| [Water4Future, UCA Moroccan university event](https://cim.uca.ma/2026/09/23/3%e1%b5%89-edition-nationale-du-hackathon-water4future-les-inscriptions-sont-ouvertes/) | One primary document retrieved. Published 23–24 November event dates show it is finished. Its old opening headline is retained as an organizer claim, not current open registration. Organizer/format/application cutoff/link and material participation details remain unverified by the narrow parser. Needs review. The earlier Phase 1 record identifies the Moroccan in-person event; that prior classification is not silently promoted to a newly verified field. |
| [Game Off 2026, official GitHub organizer announcement](https://github.blog/open-source/gaming/game-off-2026-the-theme-is-shift/) | Primary retrieval unavailable; no document or positive fact manufactured. A subsequent bounded robots diagnostic identified a private/reserved DNS answer (`DNS_PRIVATE`) on this computer. No DNS override, redirect bypass or fallback to unapproved mirrors. Morocco eligibility remains unconfirmed. |
| [Game Off 2025, official GitHub announcement](https://github.blog/open-source/gaming/github-game-off-2025-theme-announcement/) | Historical lead; same DNS refusal prevents fresh primary verification. Its year in the collected title is not converted into invented event dates. Needs review. |
| [Data-Territoires 2026, HCP](https://www.hcp.ma/region-tanger/Datathon-Data-Territoires-2026_a804.html) | One official document retrieved. Explicit **30 October 2026** application cutoff is date-only and expired. Current registration is closed independently of future deliverables/final dates. Other missing facts remain missing. Needs review. |

Measured first run: **4 completed records, 2 primary documents, 6 request attempts (including DNS refusals), 96,363 bytes, 7.07 seconds wall time, 6 cited source claims, 0 facts-verified recommendations**. Do not interpret the old university “open” wording as a current confirmed-open claim. No positive result was fabricated.

The four source cases do not themselves produce a fresh duplicate warning. A separate **recorded-real-evidence regression** uses that actual Water4Future URL against its genuine Phase 1 catalog draft (`uca-rss:https%3A%2F%2Fcim.uca.ma%2F%3Fp%3D5562`): existing matching logic reports `same-official-url`. This is explicitly a local prior-catalog fixture and recorded evidence, not a claimed production duplicate or another live source check. It stays unpublished.

Repeating the real CLI job used **zero source requests**, replayed all four receipts and created no duplicate identities/results. Hashes of existing local catalog, stage, private, settings, delivery and control tables were unchanged; all six reference catalog editions stayed drafts. The source failures are separate from successful retrievals.

## Measurements, tests and limitations

- Typecheck passes.
- **44 targeted core tests pass**: authorization/scoping, missing/conflicting facts, source/DNS/access limits, byte limits, retries, independent source failure, interrupted job recovery, concurrent claims/results, lost acknowledgements, real recorded duplicate matching, source/owner fencing, publication policy and existing publication/email boundaries.
- **2 Chrome/WebKit browser tests pass**: EN/FR/AR, RTL, 320/390/1280 widths, 200% text enlargement, keyboard and owner/non-owner isolation. A confirmed French WebKit fieldset-legend overflow was corrected with one scoped wrapping rule; public agenda styles/icons are untouched. Screenshots are `.local/verification/screenshots/{Chrome,WebKit}-{en,fr,ar}[-panel].png`. Physical iPhone testing was not performed for this phase.
- **4 actual built-Worker tests pass**: new verification HTTP path and existing owner, external-intake and private-create boundaries. API credential cannot publish; zero notifications/emails/publications are created, including when notification opt-in is enabled in a local fixture.
- Native D1 integration measured claim **6 calls**, three-document result **14 calls**, receipt replay **2 calls**. Including simulated acknowledgement loss: 26 calls / 37 SQL statements / 52 rows read / 34 written across five API invocations. These are local binding metrics, not deployed isolate CPU figures or a guarantee at larger scale. No Worker CPU experiment was repeated.
- Heavy source retrieval/parsing stays in Node. The parser remains intentionally narrow and cannot understand every prose rule or hidden registration condition. Both international primary checks remain blocked on this machine; hosted-runner access has not been tested. Same-origin-only evidence intentionally leaves external application platforms for later audited support.
- [GitHub billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions) documents free standard hosted runners for public repositories; private/internal usage and artifact storage have applicable allowances. This workflow uses neither larger runners nor a paid API, retains only a tiny aggregate for one day and stays manual. Its five-minute timeout is below GitHub's [hosted-job limit](https://docs.github.com/en/actions/reference/limits). Verify applicable allowance/environment protection availability before activation; no billing changes are made here.

## Exact local PowerShell commands

Run from `.local/intake-release`. These commands never load production/email env files. Node 24.22 is pinned; do not print the generated key or paste it into chat.

```powershell
$node24 = (npx.cmd --yes --package=node@24.22.0 --call 'node -p process.execPath' | Select-Object -Last 1).Trim()
$env:PATH = (Split-Path $node24 -Parent) + ';' + $env:PATH
npm.cmd run typecheck
node --test test/verification.test.ts test/automation.test.ts test/discovery-security.test.ts test/automation-extraction.test.ts test/publication-policy.test.ts
node --test test/browser/verification.test.ts
npm.cmd run build
node --test test/production/verification.test.ts test/production/discovery.test.ts test/production/external-intake.test.ts test/production/private-create.test.ts

# Bounded real evaluation: respects the persisted one-hour cooldown.
node scripts/evaluate-verification.ts --live-public-sources
```

For interactive owner review, use one PowerShell session for the preview and CLI so the ephemeral key is shared through the process environment, without a key file:

```powershell
$env:VERIFICATION_RUNNER_SECRET = [Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant()
$env:VERIFICATION_RUNNER_ORIGIN = 'http://127.0.0.1:4198'
$verificationPreview = Start-Process -FilePath $node24 -ArgumentList @('scripts/preview-verification.ts','--port','4198') -WorkingDirectory (Get-Location).Path -WindowStyle Hidden -PassThru
# Open http://127.0.0.1:4198/admin/discovery/inbox; sign in as local Aya.
# Existing real results are at /admin/discovery/verification.
# Once the preview is ready and the dispatch cooldown permits:
node src/verification-cli.ts --local --run-id ('owner-' + (Get-Date -Format yyyyMMddHHmmss)) --limit 2 --submit
# Stop only this preview when finished:
Stop-Process -Id $verificationPreview.Id
Remove-Item Env:VERIFICATION_RUNNER_SECRET
```

`--submit` cannot publish or send mail. `API_429` means wait for the cooldown/budget; do not reset/copy the database. Repeating an existing job requires its original claim parameters, checkpoint and API origin. Checkpoints cannot be moved between origins. The earlier evaluation created the local store and consumed one dispatch allowance. Local preview sessions are demo identities only; they never migrate into production accounts.

## Controlled production-release requirements — not executed

1. Owner approval of this code, migration 0011 and exact workflow revision. Keep current owner publication emails as they are; preserve `AUTO_PUBLICATION_ENABLED=false`, global/source permissions off, emergency stop on and `AI_EXTRACTION_ENABLED=false`.
2. Prepare/review a dedicated **0011-only** Wrangler migration pack and checksum journal using the established procedure; inspect exact production account/UUID, all ten prerequisite checksums and current recovery capability. Do not repurpose the frozen 0008–0010 mirrors, reset data or repeat expensive rehearsals without a material discrepancy. This task applies 0011 only to local fixtures.
3. Configure a new high-entropy API secret securely in the Worker and protected `discovery-verification` GitHub environment, distinct from intake and publication-verifier credentials. No Google, Resend, Cloudflare account/D1 or private-user credential belongs in the runner. Do not paste secrets into chat or store them in Git/artifacts.
4. Protect that environment with the exact release branch, owner reviewer and no administrator bypass; set `APPROVED_VERIFICATION_SHA` and the exact HTTPS `VERIFICATION_RUNNER_ORIGIN`. Publish only after approval. Register this new workflow path using the already documented [minimal skipped branch bootstrap](collector-first-run.md#minimal-workflow-registration-bootstrap) if GitHub cannot discover it; remove the temporary trigger before any real run. Do not merge unrelated work or leave a push/scheduled trigger.
5. After approved migration/deployment, enable only the scoped verification API, then execute one bounded **manual verification-only** hosted run with explicit result submission. Verify public-source access (including the currently blocked GitHub host), candidate history, replay and no publication/email effects. Do not claim a real hosted run or deployed verification CPU validation from these local results.

**Recommendation: GO for local owner review of the complete verification-to-review path. No production activation is performed or recommended implicitly.** International fresh evidence, narrow extraction coverage and first hosted execution remain explicit release limitations; do not weaken policy to force a positive recommendation. Stop here without new research or optimization cycles.
