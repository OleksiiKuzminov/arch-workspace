---
name: docs-review
description: Review architecture docs for broken relative links, missing front matter, Mermaid syntax issues, catalog id mismatches, and secret-like strings. Use when checking docs before a review. Don't use for writing new workflow or system content.
---

# Docs review

Check the changed docs and report findings. Do not silently rewrite facts.

1. Relative Markdown links resolve to existing files.
2. Markdown docs that use templates include `id`, `owner`, `status`, and `last-reviewed`.
3. Mermaid appears as `.mmd` files or fenced `mermaid` blocks.
4. System ids in workflows and integrations exist in `docs/systems/catalog.md` once that catalog has real rows.
5. Capability ids in `catalog/catalog.yaml` match `catalog/<id>.yaml` files.
6. No secret-like strings, including private-key headers and GitHub token prefixes.
7. Unknowns are marked `Open question:` rather than guessed.
8. Run `bash tools/lint-docs.sh` and `npm run validate-catalog` when those tools are available.
