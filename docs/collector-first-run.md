# External collector — isolated runner validation

This document records the historical collection-only revision **41842cba** and its first hosted run. The subsequent, separately authorized protected production intake is documented in [external-intake-release.md](external-intake-release.md); the current workflow can explicitly submit through its owner/branch/revision/environment gates.

This branch contains the standalone Node collector and a collection-only GitHub workflow. It deliberately excludes the intake handler, migration 0009, Cloudflare config and application changes. It is based on the existing Phase 1 commit, not on the uncommitted experimental Worker code. No changes are merged to main or production.

## Run boundary

`external-collector-dry-run.yml` uses only `workflow_dispatch`, a five-minute standard Ubuntu runner, one non-cancelling concurrency group, `contents: read`, immutable official action SHAs and `.node-version` (24.22.0). `npm ci --omit=dev --ignore-scripts` uses the existing lockfile. Only runtime dependencies are installed. The five standalone tests use built-in Node test/assert APIs.

There is no send step, environment, secret reference, Cloudflare credential, D1 binding or deployment command. `submit` defaults to false; true skips the entire job. Only the dedicated feature branch can execute this workflow. No schedule exists. Existing account/authentication/email/source-sync settings are untouched.

## Minimal workflow registration bootstrap

GitHub's [workflow_dispatch documentation](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_dispatch) requires a default-branch workflow for initial discovery, but also documents branch dispatch after a workflow has run once. To leave main unchanged, a temporary feature-branch-only `push` trigger registers this workflow. The collector job explicitly requires `workflow_dispatch`, so the bootstrap is a skipped run: no checkout, dependency installation, retrieval or submission. A follow-up commit removes `push` before the single real manual dispatch. Do not repeat the bootstrap or run another collection automatically if the manual run fails.

## Local commands

Use Node 24.22.0 from `.node-version` on PATH:

```powershell
node --version
npm.cmd ci --omit=dev --ignore-scripts --no-audit --no-fund
node --test test/collector-standalone.test.ts
node src/discovery-collector-cli.ts sources
node src/discovery-collector-cli.ts collect --output .local/discovery-external/bundle.json
node scripts/report-collection.ts
```

Output files are create-only. Use a fresh ignored output directory/store for another authorized run. No secret is needed for collection. The generic `send` CLI is retained for compatibility with the local intake work, but it is never called by this workflow.

## Public artifact and quality interpretation

Only `public-report.json` is uploaded, with one-day retention. The runner-local full bundle is not uploaded. The report contains public event titles/URLs, stable source identities, separate event dates, unknown registration/eligibility fields, response hashes, counts and sanitized failure codes. It omits raw responses/excerpts, headers, environment variables and credentials. No private data is retrieved.

The report validates every normalized batch and its complete source/part roster. It counts distinct `(source, externalId)` identities and normalized output duplicates; internal adapter duplicate filtering is **not measured**. Cross-source URL matches are reported, not silently merged. Event schedules are classified only from source-provided event dates, never inferred from titles or registration status. A historical or upcoming event is not necessarily accepting applications. Missing dates, eligibility and deadlines remain unknown. An owner must assess relevance and current availability using official evidence. Source successes with zero candidates remain successful. A source failure is preserved in the report and fails the quality-report step after artifact generation.

Retrieval retains source/origin allowlists, robots checks, redirect rejection, one-second origin spacing, eight-second request timeouts, bounded retries, per-source byte/request limits, six requests/origin and 40/run. Data is extracted without AI inference.

## Cost and activation

The repository is public. [Standard hosted runners are free for public repositories](https://docs.github.com/en/billing/concepts/product-billing/github-actions). This uses a standard Ubuntu runner, no larger runner or paid service. Artifact storage remains subject to account limits; the single sanitized report is bounded well below the 2MiB runner-local bundle and retained for one day. No dependency cache is created.

Only after owner approval: review and release migration 0009 and the disabled-by-default intake separately, configure a new protected production-only HMAC secret on Worker and GitHub, then use an explicitly approved submission workflow. This branch does not activate that path. No production secret is required or configured for this test.
