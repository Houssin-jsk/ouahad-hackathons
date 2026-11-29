# Verifier: isolated first hosted evaluation

This feature branch contains the Node verification engine and a credential-free public-fixture entry point. It excludes migration 0011, verification/intake API changes, owner UI changes, Cloudflare configuration changes and the private candidate-export client from the uncommitted Phase 2.3 worktree. Nothing is merged into main or the production branch.

## Run boundary

`src/verification-evaluation-cli.ts` reads only `data/verification-public-fixtures.json`. Four real public announcements are copied from collector run 46034666254: UCA Water4Future, GitHub Game Off 2026, GitHub Game Off 2025 and HCP Data-Territoires. One identical fixture is deliberately repeated to test identity deduplication. Water4Future also matches an explicitly labelled public Phase 1 reference fixture; this is not a claim about production catalog state.

There is no endpoint, submission, credential or database option. Production/intake/email credential environment variables are rejected. No Worker, D1 runtime, owner API client, Resend delivery or publication runner is imported. Source acquisition remains limited to the approved public HTTPS origins and validated same-origin links. Missing facts and Morocco eligibility remain unconfirmed. Publication is always forbidden, including a successful factual recommendation.

The already registered `.github/workflows/external-collector-dry-run.yml` path is replaced **on this branch only** with the isolated evaluation job. The collector on main/release branches is unchanged. GitHub supports dispatching a registered workflow using a selected branch; this avoids adding a registration push trigger or modifying main. The workflow contains only `workflow_dispatch`, is restricted to this exact branch and the existing owner actor, uses `contents: read`, pinned official action SHAs, Node 24.22.0, serialized concurrency and a five-minute timeout. It references no secret or protected production environment. Checkout does not retain its credential. Only standard Ubuntu runners and runtime lockfile dependencies are used.

One manual dispatch is authorized. A transport timeout must be reconciled against existing runs for the tested SHA before any decision; it must not be retried blindly. No failed-job rerun or further optimization experiment is included.

## DNS finding and correction

The earlier predicate rejected the entire `192.0.0.0/16`. Local DNS resolves `github.blog` to `192.0.66.2`, which is outside the special-purpose `192.0.0.0/24` and `192.0.2.0/24` networks. That earlier refusal was a prefix-classification false positive, not proof that DNS returned a private target. [IANA IPv4 special-purpose registry](https://www.iana.org/assignments/iana-ipv4-special-registry), [IPv4 allocation registry](https://www.iana.org/assignments/ipv4-address-space).

The evaluator uses explicit special-purpose CIDR blocks rather than a host/IP exception. Private, loopback, link-local, shared, documentation, benchmark, multicast and reserved addresses stay blocked. IPv6 prefix matching is normalized through Node's native BlockList, retaining the global-unicast restriction and refusing Teredo/6to4, benchmark/documentation and mapped/private addresses. [IANA IPv6 registry](https://www.iana.org/assignments/iana-ipv6-special-registry).

Every actual request pins its validated DNS answers to the TLS connection; **any** unsafe answer blocks the request. The hosted report records the source hostname, decision and public answers only, with counts instead of private IPs. No unsafe address range is allowlisted and no DNS, access, TLS, robots or redirect protection is bypassed.

## Measurements and evidence

The public JSON report records per-source retrieval outcome, sanitized failure reason, documents/hashes/timestamps, supported and missing fields, application precision, current registration classification, eligibility/fees/conflicts, public-reference duplicate signals, request attempts, decoded response bytes, wall time, Node process CPU and peak RSS. These are Node/Linux measurements, not Cloudflare isolate metrics. A cache-only second processing pass confirms stable identities/results with zero new source requests; it is not a second live verification run.

Caps remain four distinct candidates, three documents/candidate, six request attempts/candidate and origin, 24 attempts/run, 256 KiB/document, no redirects, one transient retry, 45 seconds/candidate and 180 seconds total. The five-minute Actions timeout includes installation/tests. Only structured public claims/citations and DNS decisions are uploaded for one day, never raw HTML, complete text snapshots, checkpoints, headers, private D1 records or credentials. Source failures do not fabricate positive results or automatically make the evaluation job fail; incomplete execution or test/code failures do.

Local checks: five standalone unit tests and project typecheck pass. The evaluator's dependency graph contains Node built-ins and Zod only. The workflow installs runtime dependencies reproducibly with lifecycle scripts disabled. No hosted execution is claimed by these local checks; the final run URL, tested SHA and actual measurements are reported after the single authorized dispatch.

## Commands

```powershell
# Node 24.22.0 from .node-version must be on PATH.
node --test test/verification-standalone.test.ts
node src/verification-evaluation-cli.ts --output .local/verification-hosted/public-report.json
```

Reports are create-only. No `--submit` option exists. Do not run another live collection merely to regenerate a report.

## After evaluation

Stop for owner review. Protected production integration remains separate: incorporate the reviewed DNS correction into the full Phase 2.3 branch, review/release the 0011-only migration using the established recovery procedure, configure a dedicated scoped API key in the Worker and protected verifier environment, bind the approved immutable revision, and authorize one manual verification-result submission. Keep auto-publication/source permissions off, emergency stop on, AI off and schedules unchanged. This branch has no production credential or integration capability to activate.

## Actual hosted result — 29 November 2026

- Branch: `codex/verification-hosted-evaluation`; tested code: `26ebb307c09b1cf233a3c796869a3eeb27450097`.
- [Run 46207106805](https://github.com/Houssin-jsk/ouahad-hackathons/actions/runs/46207106805), one manual dispatch, attempt 1, **success**. No retry or additional live evaluation was executed. Any subsequent evidence-only commit does not change the tested code.
- Created 00:35:23 UTC, finished 00:35:49 UTC: **26 seconds** including queue/finalization; runner job **21 seconds**. Verification wall time **9,983 ms**, Node process CPU **80.185 ms**, peak resident memory **124,416 KiB (~121.5 MiB)**. CPU excludes module startup before the evaluation timer; the job/step wall times include startup. These are not Worker CPU measurements or whole-job memory samples.
- Five fixture rows became **four identities**, removing one deliberately repeated input. Four primary retrievals succeeded, zero failed; **four documents and nine cited field claims** (four titles and five other field claims), no evidence conflicts, zero facts-verified recommendations. One Water4Future public-reference duplicate signal; no production catalog lookup or duplicate claim was made.
- **Seven public HTTP requests**, including three robots requests; **476,614 decoded response bytes** including robots. Largest evidence document **191,559 bytes**, below 262,144; maximum candidate requests 2/6, origin requests 3/6, run requests 7/24; longest candidate 5,328/45,000 ms, run 9,983/180,000 ms. No transient retries, redirect following or budget overruns occurred. There were no primary-retrieval failures in this acceptance sample; mocked access/network failures remain covered by tests.
- Cache-only repeat reused all four identities with identical results and **zero requests**. Publication, production API calls, D1 access, notifications and AI all remained unavailable/off.

| Public announcement | Requests / bytes / wall ms | Evidence established | Remaining limits |
| --- | --- | --- | --- |
| [UCA Water4Future](https://cim.uca.ma/2026/09/23/3%e1%b5%89-edition-nationale-du-hackathon-water4future-les-inscriptions-sont-ouvertes/) | 2 / 53,818 / 5,328 | Title; date-only event 23–24 November 2026; historical opening announcement; Moroccan university student audience text | Event already finished. Current registration stays unverified despite the old opening text. Organizer/format/location/application/deadline/fees not established by this extraction; external evidence link refused; public-reference duplicate flagged. |
| [Game Off 2026](https://github.blog/open-source/gaming/game-off-2026-the-theme-is-shift/) | 2 / 191,828 / 1,829 | Title and organizer-linked itch.io application URL | itch.io is outside the audited same-origin fetch boundary and was **not requested**. Event dates, registration cutoff/status, organizer/format, fees and affirmative Morocco eligibility remain unverified. |
| [Game Off 2025](https://github.blog/open-source/gaming/github-game-off-2025-theme-announcement/) | 1 / 188,430 / 944 | Title | Historical reference by announcement identity; no event dates or current registration inferred from its year/title. Remaining essential facts unverified. |
| [HCP Data-Territoires](https://www.hcp.ma/region-tanger/Datathon-Data-Territoires-2026_a804.html) | 2 / 42,538 / 1,881 | Title; **date-only** application cutoff 30 October 2026 | Registration computed closed from expired cutoff; no hour/time zone invented. Organizer/event dates/format/application/participation/fees unverified. |

“Unverified” above means the bounded deterministic extraction did not establish a fact, not that the organizer necessarily omitted it. No current eligible opportunity was proven. No cross-document contradictions were observed because each candidate yielded only its primary document; this is not verification of unseen rules or off-origin registration pages.

### Hosted DNS and security

The runner resolved `github.blog` to **192.0.66.2**, matching local DNS. UCA resolved to `196.200.176.31`; HCP to `130.117.9.115`, `130.117.9.112`, `154.56.81.112`. All answers were public; no private/reserved answer or resolution failure occurred. The prior GitHub refusal was the CIDR predicate defect, not a hosted DNS anomaly. Unsafe and mixed-answer sets are still refused by unit tests; TLS lookup pins the checked answers.

The job log confirms only Contents/Metadata read permissions. No credential-pattern matches were found in the staged change or job logs. No repository secret/environment was referenced and checkout credential persistence was disabled. The evidence artifact contains one structured public JSON file, no complete HTML/text snapshots or private data. Its downloaded ZIP SHA-256 matched GitHub's digest: `758d77d6fc024a4f459a62dc0ec7dbd4ff8710e4232ae19bdbd18f3f10ac2b77`. Public results plus run/step timestamps are retained in `data/verification-hosted-run-46207106805.json`, so the one-day artifact expiry does not remove the evidence.

Repository visibility was checked as public. Standard public-repository GitHub-hosted runner compute remains free under [GitHub's documented billing rules](https://docs.github.com/en/billing/concepts/product-billing/github-actions). This run used standard `ubuntu-latest`, no larger runner or new infrastructure; artifact ZIP 2,995 bytes, one-day retention. Account-wide storage/billing usage was not audited. The only warning was the pinned upload-artifact v4 action's Node 20 deprecation; GitHub executed it under Node 24 successfully.

### Tests and decision

Local: typecheck passed, standalone safety tests **5/5**, existing automation/D1/publication/notification regressions **12/12** (isolated local D1 only). Hosted: reproducible runtime-only installation, standalone tests **5/5**, live evaluation and artifact upload all passed. No migration/backup/CPU experiments or production checks were repeated.

**GO for the hosted evaluation objective; no production activation performed.** The next owner-approved task is integrating the tested standalone engine/DNS correction with the already implemented scoped verification APIs, reviewing migration 0011 using the existing release procedure, and authorizing one protected verification-result submission. Explicitly audit any required off-origin registration/rules host before allowing retrieval. Such integration must keep owner review, automatic publication OFF, emergency stop ON, AI OFF and all schedules unchanged. This run provides no evidence to enable autonomous publication.
