# Updating a project copy

The [starter manifest](../../../../starter.json) identifies the framework release. From 2.0.0 on, each release has a Git tag such as `v2.0.0`. A higher first number means that existing copies may need manual changes. The source commit is the precise pin, and it is what an upgrade records. Workspace configuration has its own schema version. Projects may monitor the starter repository as a [GitHub source](../../knowledge-sync/references/monitoring.md) to trigger review.

## Preview

Use an approved local Git checkout of the starter with both commits available. No network request, installation, login or merge is performed. First get the reviewed release in the starter folder. Then preview the upgrade from the project root.

```bash
git -C ../arch-workspace fetch --tags
git -C ../arch-workspace checkout v2.2.0
node ../arch-workspace/tools/upgrade.mjs --repo ../arch-workspace --to v2.2.0
```

`--to` takes a release tag or a full commit SHA. The project records the commit. This runs the helper from the starter checkout, which must be at the reviewed target. The project's own `npm run workspace:upgrade` takes the same arguments but may be older than the target. A project made with `npm run workspace:create` already records its starting commit in `.workspace-base.json`. For any other copy add `--from ORIGINAL_SHA` the first time. Use the exact original starter revision. If it is unknown, establish the baseline with the owner before upgrading.

The preview compares original and candidate Git blobs with your project's committed versions. It includes shared skills (including `.claude/skills/` links), tests, tools, the documentation viewer, templates, the fictional example, CI, package files, schemas, AGENTS.md, CLAUDE.md and the manifest. Files that only your project has are left alone, whatever their name. Paths listed under `omitted` in the baseline record were left out when the project was created and are skipped. The shared ignore file adds the reports exclusion. If your ignore file has custom edits, add any newly introduced starter ignore lines (such as `/reports/`), commit the change and preview again. A missing source registry is seeded with an empty list. Existing registries are never replaced. The project's README.md, its records, MCP settings, custom catalogs, project instructions, source pins, ADRs and review dates are outside its scope. Inspect other changes manually with `git diff --stat ORIGINAL_SHA REVIEWED_SHA` in the starter checkout.

## Apply

On a clean upgrade branch, review the candidate diff and dependency changes first. Then repeat the command with `--apply`. This changes files locally without committing or pushing. A successful application updates `.workspace-base.json` and keeps its `omitted` list. Commit this file with the migration. Future runs read the saved baseline, so omit `--from`.

Exit 2 reports conflicts, including local customizations and proposed deletions. The helper applies none of the plan in that case. Resolve manually on a branch by comparing all three versions. Keep local additions. If a reconciliation must be completed manually, record the new reviewed commit and manifest version in the baseline file only after review and tests. Exit 1 indicates an invalid invocation or failed check.

After reviewing new code, use `npm ci --ignore-scripts`, `npm run fix`, `npm run workspace:doctor` and `npm run check`. Run `npm test` in the starter checkout at the target commit, or in the copy if it still has `tests/`. Inspect the final diff with owners, especially workflow permissions and schema migrations. Open a PR for review. Roll back by reverting the upgrade commit including its baseline record.

## Copies made before 2.2.0

New projects start with a summary of the goal, latest decisions, next steps and open questions in `README.md`. An upgrade never changes your README. To get the summary, add these two lines where you want it and run `npm run indexes`:

```html
<!-- generated:start -->
<!-- generated:end -->
```

## Copies made before 2.0.0

The guides for health, source monitoring and upgrades moved from `docs/` into the `references/` folder of their skills. Use the helper from the starter checkout for the first upgrade to 2.0.0 or later. A copy's older helper reports `docs/maintenance.md`, `docs/knowledge-sync.md`, `docs/upgrades.md` and an edited README.md as conflicts and stops. After the upgrade those three files remain in the project. Delete them once nothing in the project links to them.

Document status is now checked against the lists in [AGENTS.md](../../../../AGENTS.md). Map any other value with the document owner. Do not mark a document as reviewed or approved only to pass the check.
