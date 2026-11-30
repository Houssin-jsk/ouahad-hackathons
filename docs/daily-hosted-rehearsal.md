# Daily pipeline — first isolated hosted rehearsal

**PASS**, 30 November 2026. Exactly one manual dispatch, attempt 1:
[GitHub Actions run 46494260864](https://github.com/Houssin-jsk/ouahad-hackathons/actions/runs/46494260864).
Executed commit `503dac5410a1f095bb25a319b68597bf82f5c112` on
`dev/daily-discovery-verification`. The owner explicitly approved runner-local
isolation. This is **not a production intake or deployment test**.

## Actual hosted results

| Measurement | Observed |
| --- | --- |
| Standard Ubuntu runner job | 38 seconds, including installation/cleanup |
| Full workflow elapsed | 43 seconds |
| Collection-through-Desk function wall time | 17.092 seconds; not CPU time |
| Real sources attempted/successful/failed | 3 / 3 / 0 |
| Selected announcements / distinct source identities | 6 / 6 |
| Duplicate output identities / event URLs | 0 / 0 |
| Intake first submission | 6 accepted, 0 replayed |
| Exact intake replay | 6 accepted, all 6 replayed |
| Verification assignments / accepted results | 4 / 4; all Needs review |
| Verification receipt replay | All 4 replayed, zero new source requests |
| Real external requests | 6 collection + 6 verification = 12 |
| Real response bytes | 179,177 collection + 140,651 verification = 319,828 |
| Native local D1 calls / SQL statements | 147 / 226 across multiple requests |
| Native local rows read / written | 952 / 207 |
| Maximum D1 calls per authenticated HTTP request | 12 |
| Anonymous intake / verification requests | Both rejected, HTTP 401 |
| Owner-only Inbox and result detail rendering | Passed |
| FK violations | 0 |
| Public editions / private entries / publications / notifications / deliveries | All 0 |

The three sources each used two requests (robots policy plus index), below their
four-request budgets. No adapter cap was reached. Index bytes: EMI 63,951;
ADD 81,739; HCP 33,487. ETHGlobal and all six Worker-owned feeds were excluded.
Only the rehearsal job ran; legacy production submission/verification and daily
jobs were skipped. No GitHub environment/secret was referenced by this job.

## Real announcements and factual limits

| Source and public announcement | Result |
| --- | --- |
| [EMI — Hackaton Mondelēz International](https://www.emi.ac.ma/actualite/hackaton-mondelez-international-inscriptions-ouvertes) | Collected, not selected within the four-result verification budget. An opening headline alone was not treated as current registration proof. |
| [ADD — 3rd Open Data Hackathon, 21–22 December 2026, Rabat](https://data.gov.ma/fr/actualites/lancement-de-la-3eme-edition-du-hackathon-open-data-21-22-decembre-2026-rabat) | Primary document retrieved; title confirmed. Other essential facts remain unverified by this extractor, including structured event dates, deadline, current opening, participation conditions and application URL. Needs review. |
| [ADD — 2nd Open Data Hackathon, February 2025](https://data.gov.ma/fr/actualites/lancement-de-la-2eme-edition-du-hackathon-open-data-18-19-fevrier-2025-casablanca) | Historical edition identifiable in the official title, not a new current opportunity. Primary retrieved; the extractor still lacks structured dates and current registration proof. Needs review, never open/published. |
| [ADD — Appel à candidature](https://data.gov.ma/fr/actualites/appel-candidature-hackathon-open-data) | Primary retrieved; title confirmed, remaining essential facts unknown. Needs review. |
| [ADD — Trophée national et Hackathon de l’Open Data](https://data.gov.ma/fr/actualites/trophee-national-et-hackathon-de-lopen-data) | Collected, not selected within the verification budget. No eligibility or current opening asserted. |
| [HCP — Data-Territoires 2026](https://www.hcp.ma/region-tanger/Datathon-Data-Territoires-2026_a804.html) | Primary retrieved; official title and date-only application cutoff confirmed. Registration closed because its published cutoff has passed. `closed_or_historical`, Needs review. Missing organizer, event dates, format, application URL and material conditions remain unconfirmed. |

Six announcements are not six publishable/open opportunities. Collection
reported all six schedules/cutoffs/eligibility values unknown; primary
verification subsequently established one expired application cutoff. No
headline date was silently converted into a verified schedule. No conflicting
claims were extracted, which is not proof that all participation conditions are
known. No opportunity qualified for publication and no policy requirement was
relaxed. Two source identities remain unverified due to the explicit limit.

The three-source live run had **no retrieval failures**. Independent failure
reporting was checked by the focused local regression using a simulated 503
alongside healthy/empty sources; no deliberate extra live failure or second
hosted run was performed. Historical announcements with unparsed dates can
still get a bounded weekly unresolved-fact refresh until an owner rejects or
classifies them; the already-confirmed closed HCP result is suppressed unless
material evidence changes or the owner requests a recheck. This limitation does
not justify inferring dates or weakening policy v2.

## Security, artifacts and free-tier observations

All authenticated writes were asserted to have the runner's exact loopback
origin. The native database was ephemeral and was disposed after the check;
no production D1 binding, provider account, private records or delivery service
was available. In-memory HMAC/session values were never serialized into the
report. Existing API authentication, evidence, deduplication and Desk rendering
were used, rather than mocks. All public retrieval used existing audited source,
robots, timeout/retry, byte-budget and DNS-pinned SSRF protections.

Artifact `daily-isolated-rehearsal` (ID `15413985811`) is 1,953 bytes zipped,
retained one day, containing sanitized public aggregate results only.
GitHub-reported artifact digest:
`ba799ff7b3d9f07d04e68d1bd4fdf6c3f422cdfa7f67716a4c5b1c33eaab6266`.
Downloaded archive SHA-256 matched that digest. It contains only `aggregate.json`,
whose decoded JSON matches the job's report, including Unicode titles.
It excludes raw HTML, quotes, database files, checkpoints, cookies and credentials.
The job logs were checked: no unmasked token, HMAC-header or session-cookie
patterns were found. The committed harness contains no production credential.

The standard public-repository runner used no paid service. Native D1 operations
here were local to the runner, not billable production D1 usage. The maximum
12 calls/request is below the documented Free limit of 50; total run calls
must not be confused with one Worker invocation. These are hosted Node/native
D1 wall-time and row metrics, **not new production Worker isolate CPU metrics**.
This task did not repeat prior CPU, migration or backup experiments.

## Release readiness

**GO for owner-reviewed release integration; recurring activation remains OFF.**
The rehearsal validates real collection → protected intake → verification →
owner Desk with the reviewed code in isolation. Production-specific credential,
deployment and existing-data behavior remain a separate controlled release step.
See [daily-release-preparation.md](daily-release-preparation.md) for exact normal-
merge, Worker update, separate main-only SHA-pinned environment and approval
sequence. PR #1 stays open/unmerged; no default branch changes were made.

The proposed daily expression stays `17 7 * * *` UTC, not an active trigger.
Production authentication, D1/schema, schedules, email, DNS and credentials were
untouched. Auto-Publish OFF, Emergency Stop ON and AI OFF were not changed. No
publication emails or test events were created. No production activation is
implied by this successful rehearsal.
