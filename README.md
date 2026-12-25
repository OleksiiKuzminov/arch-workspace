# arch-workspace

Generic starter for AI Solution Architect work on any project. It gives Codex, Antigravity, and Grok Build a shared instruction file, shared skills, documentation folders, and templates. It does not contain a real project's workflows, systems, or internal details.

Start with the [fictional release review](examples/release-review/README.md). It connects a requirement to a manual workflow, an integration, a capability, an investigation and a proposed decision.

## What lives where

| Path | Purpose |
| --- | --- |
| [`AGENTS.md`](AGENTS.md) | Shared agent instructions |
| [`docs/`](docs/index.md) | Project documentation map, glossary, and indexes |
| [`templates/`](templates/) | Starting files for new documents |
| [`catalog/`](catalog/README.md) | Machine-readable capability or procedure entries |
| [`architecture/`](architecture/README.md) | ADRs and later design docs |
| [`.agents/skills/`](.agents/skills/) | Shared Agent Skills |
| [`tools/`](tools/) | Local lint and catalog checks |

## Open in each tool

1. Clone this repository and open the **repo root**.
2. Codex, Antigravity, and Grok Build Agents Window read root `AGENTS.md` and `.agents/skills/`.
3. Trust the workspace before expecting project MCP files to load.
4. Grok Build Cloud Agents use the repository checkout. Confirm skills and MCP in that product; hosted Cloud Agents do not read a laptop's `~/.cursor/mcp.json`.

Grok Build Terminal UI is out of scope for this starter.

## MCP

Project MCP files are present and empty:

- Codex: [`.codex/config.toml`](.codex/config.toml)
- Antigravity: [`.agents/mcp_config.json`](.agents/mcp_config.json)
- Grok Build Agents Window: [`.cursor/mcp.json`](.cursor/mcp.json)

No servers are enabled. Add a wiki, tracker, or other server later, and keep tokens in environment variables.

## Start a project

1. Make a separate project copy. Keep the starter and its examples generic. Read the [classification rules](docs/glossary.md).
2. Fill in [context](docs/context.md), [requirements](docs/requirements/README.md) and [open questions](docs/open-questions.md) using approved summaries.
3. Document one [system](docs/systems/catalog.md), [integration](docs/integrations/README.md) and [workflow](docs/workflows/README.md) using [templates](templates/). Put `id`, `owner`, `status` and an actual `last-reviewed` date in each document header. Use stable IDs in reference lists.
4. Add a [capability](catalog/README.md) and assess what can run unattended. Keep live evidence and credentials outside the workspace.
5. Investigate uncertainties in a [spike](architecture/spikes/README.md), draft an [RFC](templates/rfc.md), [review](architecture/reviews/README.md) it, and record a [decision](architecture/adrs/README.md). Include acceptance tests, owners and rollback in the handoff.

## Working with agents

| Task | Skills |
| --- | --- |
| Clarify scope and document the current process | `requirements-analysis`, `workflow-doc`, `system-card`, `integration-spec` |
| Assess a candidate for automation | `catalog-entry`, `automation-readiness` |
| Compare options and make a recommendation | `spike-research`, `architecture-review`, `adr-writer` |
| Review changes before merging | `impact-analysis`, `docs-review` |

For a read-only walkthrough, ask an agent to use `automation-readiness` on `examples/release-review/catalog/check-release.yaml`, identify the unresolved identity question and suggest one retest. Check which skills your client discovers before relying on them.

## Checks

Use Node.js 24 to match CI. Install the locked dependencies including development tools.

```bash
npm ci --ignore-scripts
npm run check
```

After changing a document or capability, run `npm run indexes`, inspect the generated differences and run `npm run check` again. Commit the generated indexes with the source change. Only marked regions of Markdown indexes are generated. The YAML catalog index is fully generated.

The [pull request workflow](.github/workflows/check.yml) runs the same checks on pull requests and pushes to main.

- `npm run lint-docs` checks metadata, structured document references, local Markdown file links, known secret patterns, and Mermaid syntax in fences and `.mmd` files. The Bash entry point remains available.
- `npm run validate-catalog` checks the schema, readiness rules, references and generated indexes. The root catalog starts empty. The fictional project and its IDs remain isolated.
- `npm test` runs regression tests in temporary directories using the fictional project and [fixtures](tests/fixtures/).

These checks cannot establish whether a source is accurate, an approval is genuine or a check is safe to deploy. Review those questions with the accountable owner. The pattern scan is limited to recognizable formats, so review the diff for sensitive material too.
