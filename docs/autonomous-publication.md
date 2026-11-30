# Autonomous publication foundation — local owner review

27 November 2026. Uncommitted implementation in `.local/intake-release`, based on production-integrated `9caa839`. The original dirty worktree and earlier experiments are preserved. No production database, Worker, GitHub workflow, schedule, authentication, DNS or email rollout was changed. No inference or live email was used.

## What works

The existing Node collector optionally retrieves primary evidence. The HMAC intake persists it alongside existing candidate/evidence history. A separate deterministic server gate can compose the existing proposal and publication statements in one native D1 transaction. First publication creates one durable owner notification intent, including ordinary manual publication. The owner-only Automation tab provides settings, source permissions, emergency stop, dry-run checks, evidence/excerpts, history, notification states and recheck requests in EN/FR/AR.

Everything starts off: deployment permission false, global enabled 0, emergency stop 1, per-source permission absent/off, notifications 0, AI false. Only isolated positive test databases activate test permissions. The persistent review preview cannot publish even if its local database settings are changed because its deployment permission is hardcoded false. There is no automatic workflow or new schedule.

## Verification and trust boundary

- Retrieval/parsing remains in Node, not the Worker. The audited registry, exact HTTPS origins, robots policy, no redirects, 8-second request timeout, one transient retry, request/origin budgets and 256 KiB primary-document bound apply. At most eight bounded JSON-LD scripts are considered; multiple Event objects are ambiguous and remain unconfirmed. Outbound URLs come from the audited registry and a same-origin official registration link, not arbitrary owner/source URLs.
- Each primary observation stores its source URL, retrieval timestamp, full decoded-response SHA-256, response byte count and a bounded escaped text snapshot. Supported JSON-LD Event fields and explicit EN/FR/AR labels produce per-field citations. French HCP application-cutoff wording is supported. Missing facts remain missing. Inaccessible rechecks append a failure result and retain older evidence.
- Application, event and project-submission dates are separate. Date-only deadlines require a named source time zone. Exact timestamps retain their offsets; display uses `Africa/Casablanca`. Registration status must be explicitly open. A submission cutoff or an upcoming final does not open registration. Malformed timestamp suffixes are not accepted as date-only cutoffs.
- The official registration URL must be HTTPS, credential-free, same-origin and successfully retrieved without a redirect. The signed proof includes its check timestamp/hash/size. Missing or unavailable registration checks defer publication. Cross-origin application platforms require additional audited support and owner review.
- Automatic publication requires complete title/organizer/format/start/end/application cutoff/registration URL, fresh primary evidence within six hours, future cutoff, unfinished event, no conflicting observations or owner assessments, and no duplicate/existing edition. Morocco events need MA and city/in-person or hybrid evidence. International events need explicit Morocco eligibility and online format. This first version also requires explicit absence of eligibility restrictions, so restricted student/professional competitions stay manual.
- Intake authentication alone cannot authorize facts. A distinct `AUTOMATION_VERIFIER_SECRET` authenticates the approved verifier's canonical proof, bound to source and external identity. Unsigned, recorded, manipulated or AI-confidence-only evidence cannot pass. The server re-extracts facts; it does not accept a `publish=true` or confidence field. The verifier key must be separate from the intake key. Protecting the trusted verifier code/key is essential: HMAC authenticates that verifier, not the website itself.
- The current collector refuses remote submission of verification envelopes. Existing production candidate submission remains compatible. Activating verified transport requires a separately approved release and restricted verifier environment. No verifier secret was provisioned. The local evaluator creates its key only in memory, so a later preview without that key correctly distrusts old attestations when reevaluated.

The parser is intentionally narrow. It cannot fully understand arbitrary organizer prose, concealed restrictions, changed site structure or inaccessible rules. No positive real listing met all requirements; this is a tested safety foundation, not evidence of useful autonomous publication recall.

## Transactions and recovery

One candidate is processed per bounded publication invocation. Settings use version checks and an audit trail. A 60-second lease serializes publication invocations. A transaction checks current settings/source versions, emergency stop, lease, latest verification, existing review/evidence fence, identity claim and per-run count. A final temporal check rejects a cutoff/evidence/lease that expires during processing. New editions, revision approval, public stages, identity claim, actor-attributed review/action, decision, notification intent and run count commit together. Failed transactions leave no draft, claim or notification behind; a deferred decision records the failure.

Run IDs and candidate IDs give stable decisions; completed replays do no work. Interrupted runs resume after lease expiry and retain their publication count. Default maximum is one, configurable to three; the one-candidate invocation bound still applies. The gate checks both approved and pending catalog identities, so an unapproved title/URL edit cannot hide an existing published edition. It fails closed if the current 500-evidence/approved-head matching window is exceeded. Existing public listings are never silently updated or withdrawn by this gate. Source changes remain in existing owner review.

Owner recheck requests are consumed locally in batches of at most two. Compare-and-set claims prevent duplicate processing; claims recover after five minutes. A newer owner request is not overwritten by an older completion. Unsupported/unavailable sources finish failed for owner attention, retaining prior evidence. Rechecks are not scheduled.

## Owner publication email

Migration 0010 creates a unique notification intent per edition on the existing owner publication action. There is no historical backfill and no repeat notice for a later revision, replay or retry. The immutable publication snapshot, mode and verification summary are retained. Publication survives a delivery failure.

EN/FR/AR HTML and text contain title, city/online format, application cutoff, primary source, published detail link, publication mode and verification summary. Dynamic text/URLs are escaped/validated; Arabic is RTL with mixed-direction isolation and no invented date-only time.

The local workflow captures one pending notice per invocation in `publication_notification_outbox`; this is explicitly **not sent**. Live code reuses the existing encrypted transactional queue, stable Resend idempotency, three-attempt/23-hour retry policy, pacing and quota handling. Provider acceptance is never called mailbox receipt. Sign-in/address codes have priority; publication notices share the existing low-priority reminder lane (20/day, 600/month), leaving the existing code lane untouched. No additional quota was enabled.

Live processing requires the independent deployment email permission, explicit notification opt-in, exactly one configured owner account/address, and that account's existing `mailbox-code` address proof. Before delivery it rechecks owner/address proof, notification consent and that the edition remains published. Withdrawal or opt-out cancels unsent mail. Changing a recipient does not rewrite an attempted message; old immutable retries fail authorization and require owner attention. No new recipient/identity merge exists. Neither the public outbox nor live sending is exposed by the owner UI. Existing reminder Cron excludes publication deliveries unless a future separate configuration explicitly allows them. A production notification runner is not wired/activated in this change.

## Real-candidate dry run

`data/automation-reference.json` contains the 16 actual public candidate records from [GitHub run 46034666254](https://github.com/Houssin-jsk/ouahad-hackathons/actions/runs/46034666254), explicitly identified as recorded reference observations. They were imported into the isolated local automation store, not represented as a newly fetched feed. `data/automation-evaluation.json` preserves the dry-run result at **2026-11-27 18:43:07 UTC** (display in Morocco through Intl).

| Measure | Observed |
| --- | ---: |
| Reference candidates / unique source identities | 16 / 16 |
| Live primary documents retrieved | 11 |
| Bounded primary HTTP requests / response bytes | 18 / 866,185 |
| Demonstrated eligible / published / notification intents | 0 / 0 / 0 |
| Unknown application cutoffs | 15 |
| Unknown Morocco eligibility among international candidates | 8 of 8 |
| Historical from normalized original end dates alone | 3 |
| Exact identity duplicates removed in reference set | 0 |
| Maximum dry-run D1 calls / SQL statements per candidate | 20 / 20 |

UCA (2), GitHub Gaming (3), EMI (1), ADD (4), and HCP Tanger (1) supplied primary documents. Hack Club's three external organizer origins were not automatically trusted; the two ETHGlobal detail pages remained unavailable/over budget. Success retrieving an ADD article does not verify its application facts. A subsequent one-candidate owner recheck also handled an unavailable ETHGlobal origin gracefully (one HTTP request, zero publications).

HCP's primary article explicitly says applications closed **30 October 2026**; that application date was extracted independently of December deliverables/finals, so the candidate is rejected even though stages are upcoming. The preserved earlier official-source review identified ten historical leads, two upcoming leads, two ongoing calendars and two unclear calendars. Those are editorial reference classifications, not ten successfully machine-parsed historical schedules. Game Off's project cutoff is not an application deadline. ADD edition 3 and ETHGlobal Agentic Markets remain leads without confirmed cutoff/eligibility. Zero incorrect auto-publications were observed; since no real positive case was established, this does not estimate real-world precision/recall or guarantee unseen safety.

Fully evidenced **synthetic isolated fixtures**, never real listings or production data, exercise the positive Node verifier → signed intake → native D1 → atomic publication → unique local notice path. Additional fixtures cover international eligibility, stale/inaccessible evidence, conflicting statuses, historical/manipulated dates, misleading AI text, duplicate candidates, emergency races, concurrent runs, batch rollback, interrupted capped runs, replays, withdrawal before sending and notification retry identity. Latest registration-link hardening only adds rejection conditions to the saved real evaluation; no expensive repeated real-source evaluation was needed.

A successful positive fixture used **21 native D1 calls, 38 SQL statements, 60 rows read, 43 written** for publication alone. Session authorization, intake and notification work are separate invocations and are not included in that figure. Counters distinguish calls from statements; the real dry-run's initial first-row wrapper undercounted row metadata, so that snapshot's rows-read/write totals are not treated as complete. The corrected meter measures the positive fixture. No deployed-isolate CPU measurement or free-CPU compatibility claim is made.

[Cloudflare documents](https://developers.cloudflare.com/d1/platform/limits/) 50 D1 queries per Free invocation, with a batch counting as one call. [Daily Free allowances](https://developers.cloudflare.com/d1/platform/pricing/) are 5 million rows read and 100,000 written, with 5 GB account storage. Local measurements are small, but catalog-wide fences/match indexes and retained evidence grow with data. Monitor/retention design and remote lightweight gate CPU validation remain activation work; do not restart heavy Worker collection. No paid services were used.

## AI options — research only

Measured inference requests: **0**. Measured model spend: **$0**. There is no inference adapter or AI fallback; setting an AI flag cannot produce evidence or bypass policy. Model access, billing state, EN/FR/AR extraction quality and quota availability were not tested.

Estimates assume 4,000 input and 500 output tokens per candidate; retry/tool/thinking overhead is excluded.

| Option | Published allowance and estimate for 16 candidates |
| --- | --- |
| [Gemini 3.5 Flash-Lite](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite) | Standard Free input/output where eligible; free content may improve Google's products. Paid reference rates $0.30/M input and $2.50/M output imply $0.0392 for this example. No billing/account configured. |
| [Workers AI Llama 3.1 8B fp8 fast](https://developers.cloudflare.com/workers-ai/platform/pricing/) | 10,000 neurons/day Free; model rates imply about 542.56 neurons for 16 candidates. Paid token-equivalent estimate $0.005952. Exceeding Free fails without an upgrade; no upgrade made. |

Prefer evaluating structured extraction outside the Worker on public evidence only, with a zero-paid-spend ceiling, strict output schema/citations and separate human-labelled multilingual ground truth. Neither model is recommended as an eligibility authority. Explicit approval of model, access, data terms, token/request budgets and output evaluation is required before implementing/activating inference.

## Local commands and preview

Use supported Node **24.22.0** (or a supported newer engine). These commands do not load production env files or use `OUAHAD_D1_PATH`:

```powershell
Set-Location 'C:\Users\ouaha\OneDrive\Desktop\ouahad-hackathons\.local\intake-release'
node --version
node scripts/preview-automation.ts
# http://127.0.0.1:4199/admin/discovery/automation
# Sign in as local Aya (owner); Sami must receive 403.
```

In another PowerShell window:

```powershell
Set-Location 'C:\Users\ouaha\OneDrive\Desktop\ouahad-hackathons\.local\intake-release'
node scripts/automation-cli.ts evaluate
# Optional: consume up to two rechecks previously requested in the owner UI.
node scripts/automation-cli.ts recheck
# Explicit local captures only; returns off until the local notification opt-in is set.
node scripts/automation-notifications.ts ar
npm.cmd run typecheck
npm.cmd test
node --test test/browser/automation.test.ts test/browser/discovery.test.ts test/browser/email-templates.test.ts
npm.cmd run test:production
```

The preview/evaluator migrate only `.local/d1-automation`. Each new evaluation/recheck report uses a timestamped create-only file under `.local/automation`; earlier reports are preserved. `evaluate` makes bounded public HTTP requests, never email/model calls. The preview's deployment gate remains false. A later preview re-evaluation without the evaluator's ephemeral key deliberately flags its prior proof untrusted.

## Release requirements and recommendation

**GO for local owner review. NO-GO for autonomous production activation now.**

Before a separately authorized release:

1. Review migration **0010** and prepare a dedicated validated migration pack/ledger using the established Wrangler backup/recovery procedure. This migration rebuilds the email parent/reservation tables to add a publication kind; local representative upgrade verifies exact queued ciphertext/retry/reservation preservation, approved catalog/private data, zero FK violations and repeat application through the ledger. Remote migration/restore verification for 0010 has not been performed. Frozen 0008/0009 release tools intentionally refuse an unexpected migration set by default.
2. Approve trusted verifier code and a protected verifier environment/key, separate from intake credentials. Permit verification envelopes only after an explicit reviewed release; keep the collector unable to call owner publication routes. Add an approved coordinator/owner actor identity for bounded automatic gate invocations. No coordinator or schedule is activated here.
3. Establish useful real positive ground truth and audit each allowed source's full rules/restrictions; resolve duplicate editions and expand rules only against evidence. Measure the lightweight gate on representative remote data before claiming Free CPU compatibility. Define evidence retention/monitoring thresholds.
4. Review owner recipient/language, mailbox proof and explicit notification opt-in; approve a one-message-at-a-time notification runner using existing Resend budgets. Independently enable its deployment switch only after local mocked/capture checks and an authorized live test. Existing emails, authentication and Cron schedules remain unchanged.
5. With explicit owner release/activation approval, migrate/deploy with every switch still off, smoke-test owner/public boundaries, then select audited sources and a conservative publication cap. Stop through the emergency control or deployment flag immediately if evidence/duplicates/delivery are questionable. Public withdrawal remains an owner decision. AI and new schedules require separate approval.

Current evidence is local only. Chrome and Playwright WebKit cover owner authorization, direct POST denial, CSRF/origin enforcement, EN/FR/AR, RTL, 320/390 px, keyboard and 200% text enlargement. Physical iOS and deployed automation were not tested. Screenshots are under `.local/automation/`; no new public UI or icon assets were changed.

## Verification results

- Typecheck passed.
- Full existing/core suite: 96/96 passed; expanded automation suite then 12/12 passed, including the added recheck-recovery and approved-head duplicate regressions.
- Owner automation plus existing Desk/email browser suite: 5/5 passed in Chrome/WebKit; final automation rerun 2/2 passed.
- Actual cf build and local built-Worker suite: 4/4 passed, including owner automation language rendering, denied direct POSTs, dry-run evaluation, unchanged public/private create and dedicated intake boundaries.
- Native D1 upgrade/repeat test: exact pre/post rows preserved, zero FK violations, no retroactive notifications.
- Evidence logs are local in `.local/automation/`; later final runs supersede intermediate fixture-development failures. No remote CPU, migration, backup, deployment or live-mail experiment was performed.
