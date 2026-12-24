# Architecture workspace

## Purpose

Generic starter for AI Solution Architect work on any project: document workflows, systems, and integrations; record decisions; and keep a catalog of capabilities that later automation can use.

This repository is project-agnostic. Do not treat example placeholders as facts about a real system.

## Map

- `docs/index.md` — map of documentation
- `docs/glossary.md` — shared terms and classification rule
- `docs/workflows/` — as-is and to-be workflows
- `docs/systems/` — system catalog and system cards
- `docs/integrations/` — contracts between systems
- `catalog/` — machine-readable capability entries
- `architecture/adrs/` — decisions in MADR format
- `architecture/design/` — design docs, added only when a real project needs them
- `templates/` — start every new document from a template
- `tools/` — lint and catalog validation
- `.agents/skills/` — shared skills for Codex, Antigravity, and Grok Build

## Conventions

- One document per workflow, system, integration, capability, or decision. Link; do not copy.
- Start from `templates/`. Keep front matter: `id`, `owner`, `status`, `last-reviewed`.
- Diagrams as Mermaid (`.mmd` or fenced `mermaid` blocks) next to the doc.
- Mark unknowns as `Open question:` instead of guessing.
- Separate facts (observed or told by an owner) from proposals.
- Use the matching skill in `.agents/skills/` for workflows, system cards, integrations, ADRs, catalog entries, and docs review.

## Hard rules

- Never write secrets, tokens, credentials, personal data, or proprietary source material into any file.
- This starter stays free of internal project details until a project owner explicitly adds approved content.
- Refer to systems by the ids used in `docs/systems/catalog.md` once that catalog has rows.
- Record any architectural choice with trade-offs as an ADR.
- Do not paste MCP tool output that contains secrets or personal data into docs.
- Do not change files outside this workspace unless asked.
- Follow the classification rule in `docs/glossary.md`.
