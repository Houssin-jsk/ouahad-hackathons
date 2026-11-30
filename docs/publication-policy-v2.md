# Evidence-based publication policy v2 — 28 November 2026

Implemented locally; **automatic publication, AI and live owner notification delivery remain OFF**. No commit, push, deployment, production access, migration, schedule or source-permission change was performed. Earlier uncommitted work is preserved. This supersedes the strict policy assessment in `first-real-candidate.md`; its historical observations remain intact.

## Exact policy changes

- An officially evidenced date-only application cutoff is sufficient before its possible closing day. It remains `YYYY-MM-DD`, with a null time zone if none was published. It is never converted to a closing timestamp. Exact timestamps retain their actual offset/instant.
- On a date-only closing day, registration becomes **unconfirmed**, independently of synchronization. A matching official application-page observation explicitly showing open, at most **15 minutes old**, is required to continue displaying open. HTTP 200, an available form URL or an unchanged page hash alone cannot renew an open claim. The check must occur during the possible closing day, not just before it. Closed observations take precedence. The commit path repeats the cutoff check.
- With a published source zone, civil dates use that zone through `Intl`. Without one, UTC+14/UTC−12 are uncertainty bounds only: the earliest possible closing day starts uncertainty; after the date has passed everywhere the listing is closed. These bounds are not assigned to the record. For a 30 November cutoff with no zone, uncertainty begins 29 November at 10:00 UTC. This conservative interval needs fresh positive evidence, rather than an invented local midnight.
- Removed the blanket requirement for “no eligibility restrictions.” An evidenced audience and applicable conditions (team size, affiliation, age, residence, etc.) can qualify. An unknown audience, explicitly unpublished material conditions or contradictory participation rules cannot. Missing prizes, mentors, submission deadline or cutoff hour alone are not blockers. A Moroccan venue does not establish universal eligibility. International online events still need affirmative Morocco eligibility.
- Mandatory fees are structured with phase, amount, currency, unit, geographic scope, source URL and quotation. Initial free registration is not evidence that later rounds are free. Unknown overall mandatory-fee coverage blocks automatic publication. Known paid participation is allowed when the full applicable fee schedule is verified and disclosed. Prize money is not extracted as a fee. Contradictory amounts, units, currencies, free/paid claims, audience rules or code-submission instructions block automatic publication rather than selecting a convenient statement.
- Fee and participation disclosures appear on agenda rows, listing details, owner candidate review and future publication notices in EN/FR/AR. Official source wording remains unchanged; internal phase/scope labels are localized. Dynamic content is escaped, with bidirectional isolation. Owner drafting preserves disclosures, and changes to them require acknowledgement.
- Audit decisions record **policy version 2** separately from the settings-version concurrency fence. Source authorization, signed verifier evidence, evidence freshness, same-origin application verification, owner conflict assessments, duplicate checks, atomic publication, emergency stop and durable per-edition notification uniqueness remain mandatory. Newly researched origins gain no automatic permission.

An open opportunity without any published application deadline remains a manual-review case under this task; the automatic gate still requires a verified date or timestamp. Unrecognized fee/rule formats remain unknown and need review; this deterministic parser is not a general rules interpreter. Approved snapshots are not silently rewritten to incorporate new evidence. Already queued email payloads and retry identities remain immutable.

## Real evidence, not synthetic positive examples

Both previously researched primary pages were fetched successfully on **28 November 2026, 19:34 UTC**, respecting the existing bounded transport. Two event requests plus two robots requests transferred 193,329 bytes. No further source-discovery cycle was started. Saved documents, response hashes, facts and read-only local-state checks are summarized in `data/publication-policy-v2-evaluation.json`.

| Opportunity | Verified facts | Remaining automatic-publication blockers |
| --- | --- | --- |
| [TechNovate — official Ibn Zohr/FSA call](https://fsa.uiz.ac.ma/news/251d422a-ad8c-49ac-9466-94688d8d6774) | 18–19 December 2026, Agadir; application cutoff **30 November, date only**; exactly four team members; official Google Form linked. Earlier human review confirmed organizer, venue and usable form. | Eligible audience/material participation scope and mandatory-fee coverage remain unestablished. The current generic extractor also misses organizer/location/format/open-state facts that the previous human review established; those are reported separately. Date precision and the known team condition no longer block. Neither the newly researched origin nor the cross-origin form has automatic approval. No fresh form-open check was fabricated. |
| [ML Challenge — official Hack4Hack event](https://hack4hack.com/hackathons/ml-challenge-qg4o) | Online, 3–9 December; registration closes **2 December 2026 at 18:29 UTC**; explicit worldwide participation; college students/professionals; registration/Round 1 free. Round 2 costs **INR 299/team in India or USD 10/team outside India**, including Morocco. | Published timeline says code is not needed during the round, while rules require code before Round 2 closes. Both clauses are retained: **submission-instruction conflict blocks publication**. Source permission and fresh application verification are also absent. |

**Zero real candidates qualified.** No positive real result was manufactured. TechNovate's previously owner-approved **local manual** edition remains unchanged; ML Challenge was not published. The pure factual assessment, even after the existing human-reviewed TechNovate identity facts are included, still blocks it for audience and fees. ML Challenge passes the other factual checks but fails the contradictory instructions.

The confirmed extraction changes preserve bounded fee/rule excerpts outside the short display-text window, including JSON-LD FAQ/subevent text and the public serialized submission clauses. They do not execute page scripts or use undocumented APIs. Registration windows with date-only bounds no longer imply an exact midnight/open interval.

## Targeted verification

Using the supported Node 24.22 runtime:

```powershell
npm.cmd run typecheck
node --test test/publication-policy.test.ts test/automation-extraction.test.ts test/automation.test.ts test/discovery.test.ts
node scripts/evaluate-publication-policy.ts
```

- Typecheck: passed.
- Targeted policy, extraction, automation and Discovery Desk tests: **35 passed, 0 failed, 0 skipped**, 33.19 seconds. Saved local log: `.local/policy-v2/targeted-final-v2.txt`. These include disposable local D1 fixtures, not remote migration/backup/CPU experiments.
- Fixed-clock coverage: date-only with/without a source zone, earliest final-day boundary, stale/pre-boundary/wrong-URL/closed observations, independent public-query expiry of an open claim, exact timestamp boundary, and no hardcoded Morocco offset.
- Material-condition coverage: known conditional audience accepted, unknown audience/additional rules blocked, explicit Morocco required online, later-round fees disclosed, prize exclusion, paid complete schedule accepted, fee contradictions and actual saved ML submission contradiction blocked. EN/FR/AR disclosure rendering and owner draft preservation/acknowledgement pass.
- Native local D1 tests preserve transactional rollback, concurrent/repeated-run duplicate protection, emergency-stop/source-permission fencing, durable notification capture and stable retry payload/id. Controlled synthetic fixtures demonstrate successful policy publication and **one captured notification per edition**; these are regression tests, not real opportunities.
- The existing local real manual TechNovate notification still has **one capture**, with **zero automatic publications** and **zero live email delivery rows**. Read-only reassessment hashes every application table before/after and finds no changes; foreign-key violations: **0**. Controls remain `enabled=0`, `emergency_stop=1`, `notifications_enabled=0`, version 1. Cloudflare/production was not accessed.

Local review-only fee previews are generated at `.local/policy-v2/ml-disclosure-{en,fr,ar}.html`, explicitly labelled blocked. They do not create catalog records or notifications.

## Decision

**GO for owner review of the local policy changes; NO-GO for automatic activation or claiming a real automatic-publication success.** TechNovate needs authoritative audience/fee evidence; ML Challenge needs organizer clarification of code-submission requirements. Any later source authorization or activation remains a separate explicit owner decision. No additional research or optimization cycle is started by this result.
