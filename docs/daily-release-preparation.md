# Daily pipeline hosted rehearsal and release preparation

30 November 2026. Implementation commit:
`29414d64024922d3f41c212f0a4f0d94cc8d8c03`, pushed to
`dev/daily-discovery-verification`; remote identity verified as `Houssin-jsk`.
Private author addresses were not printed. Only the 16 scoped implementation,
test, workflow and documentation files were committed; ignored local evidence,
credentials and other worktrees were excluded.

## Fresh findings

- [PR #1](https://github.com/Houssin-jsk/ouahad-hackathons/pull/1) is open,
  unmerged and conflict-free. Base `main` is
  `4fc3440e96634f7131b632d88751ef46314a47c3`; its retained head
  `codex/external-intake-release` and equivalent `dev/external-intake-release`
  point to `d5581debf25a221ff7a0344b20291eb8a50a7b0c`.
- A non-mutating `git merge-tree --write-tree origin/main HEAD` check succeeds
  for the daily implementation. It does not update any branch or working tree.
- The registered collector workflow is active in GitHub's workflow registry
  (ID `432945492`), but the workflow file is **not currently present on main**.
  It exists on the release and daily feature branches. Before any future cron,
  confirm the complete workflow file, not merely the registry entry, exists on
  main. A feature-branch rehearsal must use its explicit ref; if GitHub refuses
  dispatch because of default-branch discovery, stop rather than silently
  bootstrapping main under this authorization.
- Existing protected environments `discovery-intake` and
  `discovery-verification` require an owner reviewer and permit only
  `dev/external-intake-release`. Their approved SHA pins still match `d5581de`.
  Each contains only its corresponding scoped HMAC secret. No policy, variable
  or credential was changed.
- The production API version predates the new `selection: daily` claim field.
  Consequently, a full rehearsal of this feature against production would need
  a separately authorized Worker update and protected branch/SHA gate changes.
  Do not dispatch a workflow that bypasses those protections or would simply
  skip all jobs.

## Source split and safeguards

Cloudflare retains `uca-rss`, `hack-club`, `github-gaming-rss`, `fst-fes-rss`,
`hcp-rss`, `technopark-rss`. GitHub's fixed daily collection profile contains
only `emi-news`, `add-news`, `hcp-tanger`. The profile validates that none is
also enabled in the Worker source list. ETHGlobal stays excluded.

The proposed cron remains **`17 7 * * *` UTC**, with verification depending on
successful collection/intake. No timer stanza is active. Auto-Publish OFF,
Emergency Stop ON, AI OFF remain required. Verification never calls the
publication/notification functions. No live email or public event is needed for
a rehearsal. The full bounds, retry/replay and freshness behavior are documented
in [daily-discovery.md](daily-discovery.md).

Fresh checks for this task: typecheck, diff whitespace check and nine focused
daily/collector checks pass. No unrelated CPU, backup, remote migration or
historical optimization experiment was repeated. The earlier 28 passing checks
remain the baseline for unchanged application/UI behavior.

## Approved isolated hosted rehearsal

The owner explicitly approved a runner-local isolated rehearsal. The same
registered workflow now has a default-false `rehearsal` input and a separate
manual-only job restricted to the owner and `dev/daily-discovery-verification`.
`rehearsal_sha` must match `GITHUB_SHA`; all other modes remain false for this
dispatch. It uses pinned actions, Node 24.22.0, locked dependencies, read-only
repository permissions, serialized concurrency and a five-minute timeout.
The job references no production environment or secret.

`scripts/rehearse-daily.ts --live` retrieves the real fixed source profile and
verifies at most four candidates. It starts the existing catalog HTTP/API
implementation on loopback with fresh in-memory HMAC keys and native ephemeral
D1, checks unsigned-request rejection, discovery receipt replay, verification
receipt replay without new retrieval, owner Desk rendering, FK integrity and
zero editions/private entries/publication/notification/email writes. It exports
only public source identities, source failures, bounded outcomes, missing-fact
names, document URL/hash metadata and aggregate costs. Keys, cookies, raw HTML,
source excerpts, checkpoints and database files are never artifact paths.

The extra harness regression uses recorded HTTP fixtures and passed locally.
It is not the live hosted result. The only real hosted round must be reported
by its run URL and exact commit after dispatch. If that run fails, do not
automatically dispatch another run or substitute fixture results.

Completed: [run 46494260864](https://github.com/Houssin-jsk/ouahad-hackathons/actions/runs/46494260864)
passed at `503dac5410a1f095bb25a319b68597bf82f5c112`, attempt 1. Three real
sources yielded six distinct announcements; six intake receipts and four
verification results replayed idempotently. No production access or publication/
email occurred. See [the measured hosted report](daily-hosted-rehearsal.md).
No second dispatch or retry was performed.

## Credential preparation — specification only, not activation

| Future environment | Branch policy | Variable | Secret names only |
| --- | --- | --- | --- |
| `discovery-daily-intake` | Exact `main` | `APPROVED_DAILY_SHA` | `DISCOVERY_INTAKE_SECRET` |
| `discovery-daily-verification` | Exact `main` | `APPROVED_DAILY_SHA` | `VERIFICATION_RUNNER_SECRET` |

The pin must equal the **actual reviewed main merge commit**, not this feature
commit or a moving branch ref. It cannot be finalized before an owner-approved
merge. Reuse the already separated intake and verification credentials securely;
neither grants owner review/publication/private-record access. Do not put
Cloudflare, Google, Resend or account/session credentials in either environment.
Keep `DAILY_DISCOVERY_ENABLED` unset/false and leave both future environments
uncreated until explicitly approved. Unattended use without per-run reviewers
also requires owner approval; existing manual environments stay unchanged.

## Safe integration order — not executed

1. Complete the one authorized hosted rehearsal using an approved destination.
   A runner-isolated native D1/API rehearsal can validate real public retrieval,
   evidence, receipts, replay and Desk rendering without production credentials;
   it must be explicitly distinguished from production integration.
2. Obtain owner approval to merge PR #1 normally using **Create a merge commit**.
   Do not squash, rebase or force-push. Preserve its legacy head until resolved.
   No deployed migrations are reapplied as a side effect of merging.
3. Prepare the daily branch's incremental PR into main after #1 lands. This
   branch already descends from the exact #1 head. A normal merge preserves all
   original commits/authors/timestamps. Recheck conflicts against the then-current
   base and confirm no recurring trigger has been added.
4. With separate deployment authorization, build and deploy the reviewed Worker
   selection change using the established procedure. No D1 migration or binding,
   source cron, reminder cron, auth, DNS or email change is required.
5. With separate credential/gate authorization, configure the two future daily
   environments above and pin the actual reviewed main SHA. Keep the two legacy
   manual environment pins/branch gates functional; no weakening is necessary.
6. Obtain explicit approval for any production manual rehearsal if the hosted
   rehearsal used isolated D1. Then enable only the manual daily mode, with the
   timer still absent. Confirm stored real evidence and no publication/email.
7. Only after separate recurring-schedule approval, add `17 7 * * *` to the
   existing workflow on main, update both exact SHA pins and activate the daily
   enable variable. Do not add a second collection/verifier timer. Inspect its
   first actual scheduled run; successful manual dispatch is not proof of cron.

No merge, deployment, production migration, credential activation, recurring
workflow or production data change was authorized by this preparation report.
