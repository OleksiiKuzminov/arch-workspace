---
id: starter-upgrades
owner: Workspace maintainers
status: draft
last-reviewed: 2026-12-25
---

# Updating a project copy

The [starter manifest](../starter.json) identifies the framework release. This first version is 1.0.0. The source commit is the precise pin. Workspace configuration has its own schema version. Projects may monitor the starter repository as a [GitHub source](knowledge-sync.md) to trigger review.

## Preview

Use an approved local Git checkout of the starter with both commits available. No network request, installation, login or merge is performed. From the project root, substitute full commit SHAs.

```bash
npm run workspace:upgrade -- --repo ../arch-workspace --from ORIGINAL_SHA --to REVIEWED_SHA
```

A project copied before this command existed can run `node ../arch-workspace/tools/upgrade.mjs` with the same arguments after reviewing the helper. Use the exact original starter revision. If it is unknown, establish the baseline with the owner before upgrading.

The preview compares original and candidate Git blobs with your project's committed versions. It includes shared skills (including `.claude/skills/` links), tests, tools, templates, the fictional example, CI, package files, schemas, AGENTS.md, CLAUDE.md, README.md, maintenance guides and the manifest. The shared ignore file adds the reports exclusion. If your ignore file has custom edits, add any newly introduced starter ignore lines (such as `/reports/`), commit the change and preview again. A missing source registry is seeded with an empty list. Existing registries are never replaced. Project records, MCP settings, custom catalogs, project instructions, source pins, ADRs and review dates are outside its scope. Inspect other changes manually with `git diff --stat ORIGINAL_SHA REVIEWED_SHA` in the starter checkout.

## Apply

On a clean upgrade branch, review the candidate diff and dependency changes first. Then repeat the command with `--apply`. This changes files locally without committing or pushing. A successful application updates `.workspace-base.json`. Commit this file with the migration. Future runs read the saved baseline, so omit `--from`.

Exit 2 reports conflicts, including local customizations and proposed deletions. The helper applies none of the plan in that case. Resolve manually on a branch by comparing all three versions. Keep local additions. If a reconciliation must be completed manually, record the new reviewed commit and manifest version in the baseline file only after review and tests. Exit 1 indicates an invalid invocation or failed check.

After reviewing new code, use `npm ci --ignore-scripts`, `npm run fix`, `npm run workspace:doctor`, `npm run check` and `npm test`. Inspect the final diff with owners, especially workflow permissions and schema migrations. Open a PR for review. Roll back by reverting the upgrade commit including its baseline record.
