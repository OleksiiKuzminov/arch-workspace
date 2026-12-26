# arch-workspace

Generic starter for AI Solution Architect work on any project. It gives Claude Code, Codex, Antigravity, and Grok Build a shared instruction file, shared skills, documentation folders, and templates. It does not contain a real project's workflows, systems, or internal details.

To see what a finished set of records looks like, read the [fictional release review](examples/release-review/README.md). It connects a requirement to a manual workflow, an integration, a capability, an investigation and a proposed decision. Its decision record and two tables follow the templates. The other records are shortened and leave out template sections.

## Create a project

You need [Git](https://git-scm.com), a current release of [Node.js](https://nodejs.org) 22, 24 or newer, and an AI coding agent. No programming is involved.

1. Get the starter. Copy this repository's address from the **Code** button on GitHub and use it in the first command. A ZIP download does not work, because it has no version to record.

   ```bash
   git clone <repository address> arch-workspace
   cd arch-workspace
   npm ci --ignore-scripts
   ```

2. Create the project next to it.

   ```bash
   npm run workspace:create -- ../my-project --name "My project"
   ```

3. Run the next steps that the command prints. They install the project's tools, check it and save the first version in Git.
4. Open the project folder in your agent and say: “Use init-workspace to interview me about this project.”

You need the starter folder again only to create another project or to [upgrade](.agents/skills/workspace-upgrade/references/upgrades.md) one.

The command copies the committed starter files to a new or empty folder and adds the project files that onboarding fills in. It leaves out the starter's tests, the fictional example, the preview workflow and this README, and gives the project a README of its own. The starter commit and version go into `.workspace-base.json`, so later upgrades know where the project began. Nothing is installed, committed or pushed for you.

## What lives where

| Path | Purpose |
| --- | --- |
| [`AGENTS.md`](AGENTS.md) | Shared agent instructions |
| [`CLAUDE.md`](CLAUDE.md) | Claude Code instruction bridge (`@AGENTS.md`) |
| [`docs/`](docs/index.md) | Project documentation map, glossary, and indexes |
| [`templates/`](templates/) | Starting files for new documents |
| [`catalog/`](catalog/README.md) | Machine-readable capability or procedure entries |
| [`architecture/`](architecture/README.md) | ADRs and later design docs |
| [`.agents/skills/`](.agents/skills/) | Canonical shared Agent Skills (linked into [`.claude/skills/`](.claude/skills/) for Claude Code) |
| [`tools/`](tools/) | Local lint and catalog checks |
| [`viewer/`](viewer/README.md) | Optional site for reading the records on your computer |

## Open in each tool

1. Clone this repository and open the **repo root**.
2. Codex, Antigravity, and Grok Build Agents Window read root `AGENTS.md` and `.agents/skills/`. Claude Code reads `CLAUDE.md` (which imports `@AGENTS.md`) and discovers the linked project skills in `.claude/skills/` (if Git symlinks were disabled on Windows, run `npm run indexes` to repair local junctions).
3. Trust the workspace before expecting project MCP files to load.
4. Grok Build Cloud Agents use the repository checkout. Confirm skills and MCP in that product; hosted Cloud Agents do not read a laptop's `~/.cursor/mcp.json`.

Grok Build Terminal UI is out of scope for this starter.

## MCP

Project MCP files are present and empty:

- Claude Code: [`.mcp.json`](.mcp.json)
- Codex: [`.codex/config.toml`](.codex/config.toml)
- Antigravity: [`.agents/mcp_config.json`](.agents/mcp_config.json)
- Grok Build Agents Window: [`.cursor/mcp.json`](.cursor/mcp.json)

No servers are enabled. Add a wiki, tracker, or other server later, and keep tokens in environment variables.

## Guided onboarding

Work in the project folder, not in this starter. Ask your agent to use [init-workspace](.agents/skills/init-workspace/SKILL.md). If discovery is unavailable, point the agent to that file directly.

| Mode | Prompt |
| --- | --- |
| Initialize | “Use init-workspace to interview me about this project. Inspect existing docs first, then set up the context, tool recommendations and initial work plan.” |
| Update | “Use init-workspace in update mode. Resume pending topics and update only the source and tooling sections that changed.” |
| Diagnose | “Use init-workspace in doctor mode. Report missing context, unresolved decisions and tool setup gaps without changing files.” |

You can answer **unknown**, **skip** or **discover automatically**. The agent records interview progress in `workspace.yaml`, project instructions in `PROJECT.md` and supporting records in `docs/`. Installing tools, connecting servers or changing permissions requires separate authorization.

The conversation handles the interview and targeted updates. The local commands work offline after dependency installation.

- `npm run workspace:init` creates only missing project files. Existing notes and client configurations are preserved.
- `npm run workspace:doctor` reads local setup and reports gaps. It does not test external connections.
- `npm run validate-workspace` checks the [template](.agents/skills/init-workspace/assets/workspace.yaml) and any active configuration against the [schema](workspace.schema.json). The generic starter needs no active configuration.

## Start a project manually

1. [Create the project](#create-a-project). Keep the starter and its examples generic. Read the [classification rules](docs/glossary.md).
2. Fill in [context](docs/context.md), [requirements](docs/requirements/README.md) and [open questions](docs/open-questions.md) using approved summaries.
3. Document one [system](docs/systems/catalog.md), [integration](docs/integrations/README.md) and [workflow](docs/workflows/README.md) using [templates](templates/) or `npm run new -- <kind> <id> [--owner "<role>"]` (`system`, `integration`, `workflow`, `requirement`, `spike`, `rfc`, `review`, `adr`, `capability`). Put `id`, `owner`, `status` and an actual `last-reviewed` date in each document header. Use stable IDs in reference lists.
4. Add a [capability](catalog/README.md) and assess what can run unattended. Keep live evidence and credentials outside the workspace.
5. Investigate uncertainties in a [spike](architecture/spikes/README.md), draft an [RFC](templates/rfc.md), [review](architecture/reviews/README.md) it, and record a [decision](architecture/adrs/README.md). Include acceptance tests, owners and rollback in the handoff.

## Working with agents

| Task | Skills |
| --- | --- |
| Onboard, resume or diagnose a project | `init-workspace` |
| Clarify scope and document the current process | `requirements-analysis`, `workflow-doc`, `system-card`, `integration-spec` |
| Assess a candidate for automation | `catalog-entry`, `automation-readiness` |
| Compare options and make a recommendation | `spike-research`, `rfc-writer`, `architecture-review`, `adr-writer` |
| Review changes before merging | `impact-analysis`, `docs-review` |

For a read-only walkthrough, ask an agent to use `automation-readiness` on `examples/release-review/catalog/check-release.yaml`, identify the unresolved identity question and suggest one retest. Check which skills your client discovers before relying on them.

## Read the records in a browser

```bash
npm run viewer
```

This starts the optional [documentation viewer](viewer/README.md) on your computer and opens it. It has search, links in both directions, reviews due, open questions and an "Open in editor" button. It never changes a file. The first start installs the viewer's own packages. The checks and new projects do not need them.

To show the viewer without installing it, the starter can publish its own generic records and the fictional example with [GitHub Pages](https://docs.github.com/en/pages). In the repository settings under **Pages**, choose **GitHub Actions** as the source. The next push to main then publishes the site, and the [preview workflow](.github/workflows/pages.yml) does nothing until that is set. The site is public even when the repository is private. Projects never receive this workflow.

## Maintenance

| Need | Entry point |
| --- | --- |
| Review stale documents, health and dependencies | `workspace-health` and `npm run health` |
| Check approved sources and prepare a review | [knowledge-sync](.agents/skills/knowledge-sync/references/monitoring.md) and `npm run check:sources` |
| Preview a pinned upgrade in a project copy | [workspace-upgrade](.agents/skills/workspace-upgrade/references/upgrades.md) |

See [workspace health](.agents/skills/workspace-health/references/maintenance.md) for automated reports, dependency tracking and safe repairs.

### Release the starter

Merging to main is not a release. To publish one:

1. In the pull request, raise `version` in [`starter.json`](starter.json). Raise the first number when existing copies may need manual changes, the second for additions and the third for fixes. Once a version is tagged, `npm test` fails if files that projects receive change without a new version.
2. Later pull requests can join the same version until it is tagged. When main is ready, check that `npm test` passes there, tag its latest commit and push the tag.

```bash
git switch main && git pull --ff-only
git tag -a v2.3.0 -m "Starter 2.3.0"
git push origin v2.3.0
```

## Checks

CI uses Node.js 24. Install the locked dependencies including development tools.

```bash
npm ci --ignore-scripts
npm run check
```

After changing a document or capability, run `npm run indexes`, inspect the generated differences and run `npm run check` again. Commit the generated indexes with the source change. Only marked regions of Markdown indexes are generated. The YAML catalog index is fully generated.

The [pull request workflow](.github/workflows/check.yml) runs the same checks on pull requests and pushes to main. It also runs the starter's own tests until `workspace.yaml` exists.

- `npm run lint-docs` checks metadata, document status, structured document references, local Markdown file links and `#heading` anchors, Mermaid syntax in fences and `.mmd` files, and known secret patterns in every text file. A harmless line, such as a sample key from a public guide, passes when it contains `not-a-secret`. Every run lists the marked lines, so review them.
- `npm run validate-catalog` checks the schema, readiness rules, references, generated indexes, and `.claude/skills/` links (`npm run indexes` updates indexes and synchronizes `.claude/skills/`). The root catalog starts empty. The fictional project and its IDs remain isolated.
- Both skip untracked files and folders that Git ignores, such as cloned source code. A possible secret in an ignored file such as `.env` is printed as a note. Outside a Git repository they read everything.
- `npm test` is separate from `npm run check`. Run it after changing or upgrading `tools/`, `templates/` or schemas. It tests the starter's tools in temporary directories using the fictional project and [fixtures](tests/fixtures/).

These checks cannot establish whether a source is accurate, an approval is genuine or a check is safe to deploy. Review those questions with the accountable owner. The pattern scan is limited to recognizable formats and to values after words such as `password:` that look generated, so review the diff for sensitive material too.
