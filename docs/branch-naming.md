# Development branch names

Use `dev/...` for new development branches. `main` remains the default branch. Original commit identities, authors and timestamps are preserved; naming migration uses equivalent refs plus normal fast-forward commits for workflow branch guards, never rebase, squash or force-push.

| Previous name | Development name | Handling |
| --- | --- | --- |
| `codex/production-launch` | `dev/production-launch` | Equivalent original tip; no workflow in this branch |
| `codex/external-collector-first-run` | `dev/external-collector-first-run` | Equivalent tip first, then a branch-guard-only workflow commit |
| `codex/external-intake-release` | `dev/external-intake-release` | Equivalent tip first, then naming/workflow documentation commit; both remote heads remain synchronized for PR #1 |
| `codex/verification-hosted-evaluation` | `dev/verification-hosted-evaluation` | Equivalent tip first, then a branch-guard-only workflow commit |

## PR #1 exception

[PR #1](https://github.com/Houssin-jsk/ouahad-hackathons/pull/1) must remain open against `main`; its head remains `codex/external-intake-release`. GitHub cannot retarget a PR head, and renaming that head through GitHub closes the PR. Therefore retain this one old remote as a compatibility alias until the owner separately resolves PR #1. Normal fast-forward pushes may keep the two heads synchronized; do not merge or replace the PR just to remove its old name. Local worktrees/tracking use `dev/...`.

## Manual workflows

Each branch-specific manual workflow checks its corresponding exact `refs/heads/dev/...` ref. The registered workflow path stays `.github/workflows/external-collector-dry-run.yml`; no bootstrap, push, pull-request or scheduled trigger is added.

The `discovery-intake` and `discovery-verification` environment policies name only `dev/external-intake-release`. Preserve owner reviewers, disabled administrator bypass, secret values, and exact revision checks. Their approved-SHA variables must match the reviewed branch-migration commit before a later owner-authorized manual submission. This naming task does not dispatch any workflow or deploy a Worker. Future code changes still need a separately approved SHA and the existing reviewer gate.

Historical run reports keep the branch names and SHAs that were actually used. Operational instructions use `dev/...`. Do not rewrite historical evidence to make it look as though past runs used the new names.

After PR #1 is resolved and no other active dependency references the old head, inspect refs and policies again before retiring `codex/external-intake-release`. Keep `dev/external-intake-release`, which remains the protected manual runner branch. No production, D1, secret, email, DNS or Cron change is part of branch migration.
