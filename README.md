# arch-workspace

Generic starter for AI Solution Architect work on any project. It gives Codex, Antigravity, and Grok Build a shared instruction file, shared skills, documentation folders, and templates. It does not contain a real project's workflows, systems, or internal details.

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

## Checks

```bash
npm install
bash tools/lint-docs.sh
npm run validate-catalog
```

## Start a project

1. Copy this starter or work on a branch.
2. Fill [`docs/index.md`](docs/index.md) with the project's public or approved summary.
3. Start every new document from [`templates/`](templates/).
4. Keep secrets, credentials, personal data, and proprietary source material out of git.
