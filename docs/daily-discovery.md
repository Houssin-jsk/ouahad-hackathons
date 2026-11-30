# Daily discovery and verification — prepared, not activated

Reviewed 30 November 2026. Local branch `dev/daily-discovery-verification`, based
on `d5581de`. No commit, push, merge, deployment, secret/environment change,
production write, workflow dispatch or recurring trigger was performed.

## Exact proposed timing and overlap audit

**One GitHub Actions trigger at 07:17 UTC daily: `17 7 * * *`.** Verification
starts after the collection/intake job succeeds, through `needs: daily-discover`.
There is no independently timed verifier. Morocco civil time varies; UTC is the
schedule's reference, without a hardcoded Morocco offset.

Read-only live preflight at `2026-11-30T18:16:06.807Z` found:

| Existing execution | Ownership / treatment |
| --- | --- |
| Worker `0 6 * * *` | Existing six-source discovery; leave unchanged |
| Worker `*/5 * * * *` | Existing transactional email/reminder job; leave unchanged |
| Registered GitHub workflow | Manual dispatch only; no recurring GitHub discovery |

Saved aggregate preflight: root worktree `.local/daily-preparation/preflight.json`.
The Worker owns `uca-rss`, `hack-club`, `github-gaming-rss`, `fst-fes-rss`,
`hcp-rss`, `technopark-rss`. Collecting the previous full external profile daily
would repeat those fetches. The new fixed profile excludes them and ETHGlobal:

| External daily source | Existing audited index |
| --- | --- |
| `emi-news` | <https://www.emi.ac.ma/> |
| `add-news` | <https://data.gov.ma/fr/actualites> |
| `hcp-tanger` | <https://www.hcp.ma/region-tanger/search/datathon/> |

This adds no new sources. Verification can select eligible pending candidates
from either ingestion path, but only on already audited primary origins. The
same global Actions concurrency group serializes daily and manual workflows.
Worker and runner collection own different source IDs. Both use the existing
idempotent evidence storage; neither approves or publishes.

Two activation conflicts remain explicit:

1. GitHub schedules run from `main`. The production release remains on
   `dev/external-intake-release`; PR #1 is still open. Preserve that PR and all
   history. Releasing approved code to `main` needs owner approval.
2. Existing `discovery-intake` and `discovery-verification` environments require
   an owner reviewer for each run and allow only that development branch.
   They cannot provide unattended daily execution as configured. Keep them
   intact. After separate approval, create role-separated daily environments
   restricted to `main`, without a per-run reviewer, with exact approved SHA
   pins and only the corresponding existing scoped HMAC credential.

## Preparation and bounded behavior

The existing registered workflow now has inactive `daily-discover` and
`daily-verify` jobs and a default-false manual `daily` input. Both require the
repository enable variable; collection additionally requires this repository,
`main`, and either a scheduled event or an authorized owner manual invocation.
There is **no active schedule stanza**. Existing manual modes remain separate.

`collect --profile daily` reuses existing adapters, schema, robots rules and
source budgets, adding the verifier's public-DNS-pinned TLS transport. Collection
has a 120-second wall budget, 3 sources, at most 4 requests/source, 512 KiB/index,
one transient source retry and 1-second origin spacing. Each source contributes
at most 8 candidates (24 total parts); omissions are counted in collector logs.
These are bounded index results, not an exhaustive crawl or promise of recency.
If a source consistently reaches the cap, inspect the omissions before expanding
the profile. No hidden pagination or additional requests occur.

`send --profile daily` validates the complete profile and keeps the existing
16 KiB one-candidate envelopes, HMAC, stable batch IDs and receipts. It has a
120-second wall budget and at most 3 attempts/batch. Partial source failures are
sent to source monitoring alongside healthy results. A successful empty index
remains success. If all sources fail, failures are still recorded, then the job
fails visibly and dependent verification is skipped. Transport/authentication
failure also stops the dependency; it is never reported as an empty success.

`verify --daily --limit 4 --submit` claims up to 4 candidates after discovery:

1. Outstanding owner rechecks.
2. Never-verified current candidates, newest first.
3. Materially changed source observations, newest first.
4. Unchanged open or unavailable results from an earlier UTC calendar day, then
   other unresolved results at least seven UTC calendar days old, oldest first.

Review states rejected/duplicate/approved, attached catalog editions, and active
leases remain excluded. Manual selection behavior is unchanged. Previously
closed/historical candidates are skipped until material evidence changes or an
owner requests a recheck. History is joined by source/external identity across
evidence versions. Changed index retrieval hashes alone do not requeue old
events. Unapproved primary origins are left for owner review, rather than
repeatedly consuming the automatic queue. Completed checks satisfy only owner
rechecks requested before the job started; newer owner requests survive.

Verification retains policy v2, unknown facts, supporting links/citations,
conflicts, fees, date precision and Morocco eligibility rules. Its current limits
remain: 3 documents and 6 external requests/candidate; 24 external requests,
180 seconds and 4 candidates/run; 45 seconds/candidate; one API/network retry;
10-minute leases, one-hour dispatch cooldown and six dispatches/day. A successful
empty queue is valid. The job replays its saved immutable receipts to verify
idempotency with zero new source requests. It exports aggregate outcomes only.

Interrupted submission preserves already committed receipts/evidence. The same
saved bundle/checkpoint and run ID can resume within their existing validity
windows. Hosted runner disks are ephemeral: nothing promises recovery of an
unsent document after runner loss. A later run reclaims expired leases and
recollects permitted sources; stable identities/receipts prevent duplicate
candidate identities/results. A partial run fails the acceptance report. Do not
rerun an expired job forever; use a new invocation after cooldown.

## Focused local validation

`test/daily-discovery.test.ts` exercises real local D1 and HTTP routing:

- Existing recorded HCP index yields Data-Territoires; a reconstructed test
  primary excerpt uses its documented 30 October 2026 cutoff. This is **not a
  fresh live source check**. One verification result and citation reach the
  owner-only Desk; the expired cutoff remains closed and missing facts unknown.
- A simulated EMI 503 is independent from ADD's successful empty response.
- Three intake receipts replay without new identities. Verification replay
  makes zero new external requests and stores one result.
- New/material changes, cross-version history, retrieval-only hash churn,
  daily/weekly freshness, primary-origin exclusion, owner rechecks and caps pass.
- Owner Desk access succeeds; a second account is forbidden. Private snapshot,
  public listings, publication tables and email tables stay unchanged. No FK
  violations. Auto-Publish remains off and Emergency Stop on in the fixture.

Measured HTTP calls in this E2E: intake 3 D1 calls each (replay 2), claim 6,
result 12, verification replay 2 each. Instrumented HTTP-route totals, including owner UI
reads and explicit replay: 50 calls across **multiple invocations**, 82 SQL
statements, 182 rows read / 94 written. Maximum single API invocation: **12**.
Source retrieval attempts: 7 collection + 2 verification = 9; replay adds zero.
Local workerd metrics are not production CPU measurements or account-wide usage.

Relevant existing regression checks: collector/intake/verifier security,
idempotency, bounded failures, checkpoint recovery, owner races and policy v2;
local built Worker/public assets/intake/verification; EN/FR/AR owner Desk in
Chrome and WebKit, RTL/mobile/keyboard/owner isolation. No remote migration,
backup/restore or Worker CPU experiment is needed for this preparation.

Results: typecheck and production build pass; 28 targeted checks pass, with one
optional saved-real-evidence test skipped because its external local artifact
is absent. A release-test fixture initially lacked the new worktree's ignored
`.local` directory; creating that directory resolved it, with no code/schema
change. Workflow YAML parses, all action references are immutable SHAs, and
only `workflow_dispatch` is registered. `git diff --check` passes.

## Free-tier assessment and operational limits

Standard Ubuntu runners in this public repository are free under the current
[GitHub billing terms](https://docs.github.com/en/billing/concepts/product-billing/github-actions).
Two serial five-minute jobs bound this profile to at most 10 runner minutes/day
(310 for a 31-day month), excluding explicitly requested reruns. No daily
artifacts, caches, paid runners, additional databases or services are added.

The daily profile allows at most 12 collection + 24 verification external source
requests, separate from up to 24 intake envelopes and verification API traffic.
Retries consume those source budgets; API retry attempts have separate existing
limits. Actual fixtures were smaller. Each API call is a separate Worker
invocation; the 50-call whole-test total is not a Free invocation violation.
[D1 limits](https://developers.cloudflare.com/d1/platform/limits/) are 50 calls
per Free invocation, with batches counted as one; [daily allowances](https://developers.cloudflare.com/d1/platform/pricing/)
are 5M rows read and 100K written. Observed fixture usage is small, but production
row scans/history growth and shared account consumption still need normal
monitoring. No claim of unlimited backlog/storage or new isolate CPU measurement
is made. At four checks/day a sustained yield above four new/changed candidates
can accumulate backlog; inspect Desk outcomes before raising limits.

[GitHub scheduled events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)
can be delayed/dropped, require the default branch and can be disabled after
60 days of public-repository inactivity. Minute 17 avoids the busiest hourly
boundary; this is daily best-effort discovery, not a hard-time delivery SLA.
Inspect the workflow conclusion, source health, and Desk's verification history.

## Exact release / activation steps — NOT executed

1. Owner reviews this preparation and separately approves its release/default-
   branch integration. Use normal merges preserving PR #1 and original commits;
   do not merge merely to satisfy a timer.
2. Run affected checks and deploy the approved Worker selection/API change using
   the established build/release procedure. **No D1 migration is needed.** Keep
   all production bindings, auth, emails, both Cron expressions and publication
   gates unchanged. The new API claim field defaults to manual for old clients.
3. With explicit owner approval for unattended credential use, configure
   `discovery-daily-intake` and `discovery-daily-verification`: exact `main`
   deployment branch, `APPROVED_DAILY_SHA` equal to the reviewed default-branch
   commit, and only `DISCOVERY_INTAKE_SECRET` / `VERIFICATION_RUNNER_SECRET`
   respectively. Copy existing scoped values securely, never via logs/chat.
   Preserve the two original manual environments and their reviewer policies.
4. Keep the timer absent. Set repository `DAILY_DISCOVERY_ENABLED=true` and run
   one explicitly approved `workflow_dispatch` on that main revision with
   `daily=true`, `verify=false`, `submit=false`. This explicit daily mode writes
   candidate evidence/results to review only. Confirm source outcomes, replay,
   Desk citations and no publications/notification creation. No such hosted
   validation was run in this preparation.
5. Only after the owner's **separate recurring-job approval**, add the following
   to the existing workflow's `on` mapping (not a second workflow), release it to
   main, and update both approved-SHA pins to that exact reviewed commit:

   ```yaml
   schedule:
     - cron: '17 7 * * *'
   ```

6. Inspect the first scheduled run once. To stop recurrence, set
   `DAILY_DISCOVERY_ENABLED=false` and cancel any already-running workflow; the
   flag gates job start, not an in-flight HTTP request. Removing the timer is a
   normal subsequent code change. Existing manual operations remain available.

This release grants no approval/publication permission. Auto-Publish stays OFF
globally and per source, Emergency Stop ON, AI OFF. Verification invokes no owner
notification code; existing genuine manual-publication email delivery is retained.
