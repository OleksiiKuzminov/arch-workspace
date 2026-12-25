---
name: workspace-upgrade
description: Preview and apply a pinned starter upgrade to a project copy, identify local customizations, preserve project records and prepare a reviewable change.
---

# Upgrade a project copy

1. Read AGENTS.md and [the upgrade guide](references/upgrades.md). Verify the intended project, approved starter checkout, current baseline and target commit. Never infer the original version from a file date or use a floating revision.
2. Run the dry run in a clean checkout. List changed framework files, preserved project data, conflicts and migration steps. Review changes in tools, dependencies, client instructions and CI before execution. Inspect upstream changes outside the allowlist for manual follow-up.
3. For an authorized upgrade, create a dedicated branch and apply only a reviewed, conflict-free plan. Stop on dirty state, conflicts, removed managed files or an unexpected baseline. Propose a three-way reconciliation for local customizations. Never discard changes, reset a branch or edit real project facts to pass a check.
4. Review the diff before executing new code. Run `npm run check` in the project and `npm test` in the starter checkout at the target commit, then review every migration with the affected owner. Keep client settings, secrets, content, decisions and approval dates intact. Preserve the baseline record in the same commit as the upgrade.
5. Present old and new revisions, relevant upstream changes, test results, open decisions and rollback. Submit a PR only when requested.
