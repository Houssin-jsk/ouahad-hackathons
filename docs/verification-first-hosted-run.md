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
