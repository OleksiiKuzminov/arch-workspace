# arch-workspace

**A generic starter workspace for AI Solution Architect work, built for AI coding agents.** It gives Claude Code, Codex, Antigravity and Grok Build one shared instruction file, shared Agent Skills, documentation folders, templates and automated checks, so architecture records stay consistent, traceable and reviewable no matter which agent writes them.

**Live preview:** [oleksiikuzminov.github.io/arch-workspace](https://oleksiikuzminov.github.io/arch-workspace/) — the optional documentation viewer showing this starter and a fictional example project.

It contains no real project's workflows, systems or internal details.

## Why

Architecture work done with AI agents drifts: instructions differ per tool, decisions lose their sources, and documents go stale without anyone noticing. `arch-workspace` fixes that with:

- **One source of truth for agents.** Root [`AGENTS.md`](AGENTS.md) for Codex, Antigravity and Grok Build; [`CLAUDE.md`](CLAUDE.md) imports it for Claude Code.
- **16 shared skills** in [`.agents/skills/`](.agents/skills/) (linked into [`.claude/skills/`](.claude/skills/)): onboarding interviews, requirements analysis, workflow docs, system cards, integration specs, capability catalog entries, automation readiness, spikes, RFCs, architecture review, ADRs, impact analysis, docs review, knowledge sync, workspace health and upgrades.
- **Traceable records.** Requirements, workflows, systems, integrations, spikes, RFCs, reviews and ADRs use templates with stable IDs, owners, status and review dates.
- **Automated guardrails.** Docs lint (metadata, links, anchors, Mermaid syntax), a secret-pattern scan, catalog schema validation, and health reports for stale, orphaned or inconsistent records.
- **Clean project copies and pinned upgrades.** One command creates a project from the starter; upgrades preview changes against the recorded starter version without touching project content.

## Quickstart

You need [Git](https://git-scm.com), [Node.js](https://nodejs.org) 22 or newer, and an AI coding agent.

```bash
git clone https://github.com/OleksiiKuzminov/arch-workspace.git
cd arch-workspace
npm ci --ignore-scripts

# Create a project next to the starter
npm run workspace:create -- ../my-project --name "My project"
```

Then open the project folder in your agent and say: *"Use init-workspace to interview me about this project."*

## See it in action

- [Live viewer](https://oleksiikuzminov.github.io/arch-workspace/) on GitHub Pages.
- [Fictional release review](examples/release-review/README.md): a finished set of records connecting a requirement to a manual workflow, an integration, a capability, an investigation and a proposed decision.
- Local viewer: `npm run viewer` (read-only, with search, backlinks, reviews due and open questions).

## What lives where

| Path | Purpose |
| --- | --- |
| [`AGENTS.md`](AGENTS.md) | Shared agent instructions |
| [`CLAUDE.md`](CLAUDE.md) | Claude Code instruction bridge (`@AGENTS.md`) |
| [`docs/`](docs/index.md) | Project documentation map, glossary and indexes |
| [`templates/`](templates/) | Starting files for new documents |
| [`catalog/`](catalog/README.md) | Machine-readable capability or procedure entries |
| [`architecture/`](architecture/README.md) | ADRs, design docs, reviews and spikes |
| [`.agents/skills/`](.agents/skills/) | Canonical shared Agent Skills |
| [`tools/`](tools/) | Local lint, catalog, health and upgrade tools |
| [`viewer/`](viewer/README.md) | Optional site for reading the records |

## Guided onboarding

| Mode | Prompt |
| --- | --- |
| Initialize | "Use init-workspace to interview me about this project. Inspect existing docs first, then set up the context, tool recommendations and initial work plan." |
| Update | "Use init-workspace in update mode. Resume pending topics and update only the source and tooling sections that changed." |
| Diagnose | "Use init-workspace in doctor mode. Report missing context, unresolved decisions and tool setup gaps without changing files." |

Answers can be **unknown**, **skip** or **discover automatically**. Progress is recorded in `workspace.yaml`, project instructions in `PROJECT.md`, and supporting records in `docs/`.

- `npm run workspace:init` creates only missing project files.
- `npm run workspace:doctor` reports local setup gaps without testing external connections.
- `npm run validate-workspace` checks configuration against [`workspace.schema.json`](workspace.schema.json).

## Working with agents

| Task | Skills |
| --- | --- |
| Onboard, resume or diagnose a project | `init-workspace` |
| Clarify scope and document the current process | `requirements-analysis`, `workflow-doc`, `system-card`, `integration-spec` |
| Assess a candidate for automation | `catalog-entry`, `automation-readiness` |
| Compare options and make a recommendation | `spike-research`, `rfc-writer`, `architecture-review`, `adr-writer` |
| Review changes before merging | `impact-analysis`, `docs-review` |
| Keep records healthy and current | `workspace-health`, `knowledge-sync`, `workspace-upgrade` |

## MCP

Project MCP files are present and empty: [`.mcp.json`](.mcp.json) (Claude Code), [`.codex/config.toml`](.codex/config.toml) (Codex), [`.agents/mcp_config.json`](.agents/mcp_config.json) (Antigravity) and [`.cursor/mcp.json`](.cursor/mcp.json) (Grok Build Agents Window). No servers are enabled. Add servers later and keep tokens in environment variables.

## Checks

```bash
npm ci --ignore-scripts
npm run check   # docs lint, secret-pattern scan, catalog validation, health report
npm test        # starter tool tests (91 tests)
```

CI runs the same checks on pull requests and pushes to `main` ([check workflow](.github/workflows/check.yml)), builds the viewer ([viewer workflow](.github/workflows/viewer.yml)) and publishes the preview ([Pages workflow](.github/workflows/pages.yml)).

After changing a document or capability, run `npm run indexes`, review the generated differences and run `npm run check` again.

These checks cannot establish whether a source is accurate or an approval is genuine. Review those with the accountable owner.

## Maintenance and releases

See [workspace health](.agents/skills/workspace-health/references/maintenance.md) and [upgrades](.agents/skills/workspace-upgrade/references/upgrades.md). Starter releases are tagged (`v2.3.0` is current); the version lives in [`starter.json`](starter.json) and is recorded in each project copy so upgrades know where it began.

## License

[Apache-2.0](LICENSE)
