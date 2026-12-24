---
name: workflow-doc
description: Draft or update a project workflow document from notes or source docs, using the workflow, evidence, and gap-analysis templates plus a Mermaid diagram. Use when documenting how work is done today or how it should change. Don't use for system cards, integration contracts, or ADRs.
---

# Workflow doc

1. Read `templates/workflow.md`, `templates/evidence.md`, and `templates/gap-analysis.md`.
2. Write files under `docs/workflows/<workflow-id>/`: `workflow.md`, `evidence.md`, `gap-analysis.md`, and `workflow.mmd`.
3. Keep front matter: `id`, `owner`, `status`, `last-reviewed`.
4. Record only facts from the user or approved source docs. Mark unknowns as `Open question:`.
5. Separate facts from proposals.
6. Update `docs/workflows/README.md`.
7. Do not invent owners, systems, or steps. Do not write secrets or personal data.
