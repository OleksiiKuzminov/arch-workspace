# Workspace health

Run `npm run health` after installing dependencies. Open `reports/health.md`, `reports/health.json` and `reports/dependencies.mmd`. Reports are generated locally and excluded from Git. Keep them within the same access boundary as the project. Errors fail validation. Warnings require triage. Information rows track open work, including `Open question:` items written inside documents and capabilities. Those rows give the file and line numbers, never the text. Once an item has a row in `docs/open-questions.md`, link that page from the item and it leaves this list. A record marked accepted or approved gets a warning when template text such as `<Workflow name>` or `TBD` is left in it. In the starter, example paths are fictional and isolated.

## Commands

| Command | Scope |
| --- | --- |
| `npm run check` | Documents, workspace, catalog and health. Leaves out the starter's own tests. |
| `npm test` | Regression tests for the starter's tools. They live in the starter, not in projects made with `workspace:create`. |
| `npm run check:references` | Typed relationships, document status and stale indexes. Use `npm run lint-docs` for file links. |
| `npm run check:freshness` | Due, missing or future dates. Defaults to 90 days. |
| `npm run check:orphans` | Isolated architecture records, excluding navigation and generated tables |
| `npm run check:consistency` | Retired dependencies, workspace IDs and project facts |
| `npm run graph` | Regenerate the dependency graph |
| `npm run fix` | Regenerate indexes and graph only. Inspect the diff and rerun checks. |

## Relationships

An arrow points from a record to a dependency. Set `HEALTH_BASE` to a full commit SHA before running health to report changed records and transitive dependents of committed changes. For deletions inspect the old graph too. A mention in prose is a manual review item. Markdown links are leads, not proof.

Use distinct document and capability IDs per project. Declare `system_refs`, `workflow_refs`, `integration_refs`, `decision_refs`, `requirement_refs`, `capability_refs`, `spike_refs`, `review_refs` and `design_refs` as lists of IDs in document metadata. A capability accepts the reference fields in its schema. Use `review-interval-days` to override the default per record. Navigation pages have no review cadence. In a project with a `.workspace-base.json` record, pages still owned by `Workspace maintainers` have none either, because they describe the starter and not the project. Change the owner when the project takes a page over.

In a project copy, keep ordered priority IDs aligned with the first column of `docs/plan.md` and source IDs aligned with `docs/sources.md`. Use the supplied simple tables. Optional `project` metadata on the context page mirrors the workspace name, phase and domain. Review discrepancies with an owner. Never reset a review clock merely to silence a finding.

## Automation

[Architecture checks](../../../../.github/workflows/check.yml) runs on pull requests, merge groups and pushes to main. It also publishes a weekly summary on Mondays and a monthly review on the first day of the month, in UTC. Review stale records, unresolved decisions, open questions and orphans in the run summary. Download the report bundle for the full graph. Use `workspace-health` before decisions.

## Require a passing check

The workflow reports failures independently of branch protection. An administrator can apply the [main branch ruleset](../../../../.github/maintenance/require-check.json) once in a repository that supports rulesets. First inspect existing rules, confirm the destination and verify that the Actions job is called `check`. Skip creation when an equivalent rule exists.

```bash
gh api repos/OWNER/REPOSITORY/rulesets
gh api --method POST repos/OWNER/REPOSITORY/rulesets --input .github/maintenance/require-check.json
gh api repos/OWNER/REPOSITORY/rules/branches/main
```

The rule requires the GitHub Actions check on an up-to-date branch. It does not configure reviewers. Keep other policies intact. To roll back, disable only this named ruleset in repository settings.

See [knowledge synchronization](../../knowledge-sync/references/monitoring.md) for tracked references, change detection and semantic review.
