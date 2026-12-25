---
name: workflow-doc
description: Document a current or proposed workflow with optional evidence, automation gaps and diagrams.
---

# Workflow documentation

1. Read `templates/workflow.md` and approved sources. Start with `docs/workflows/<id>/workflow.md`. Match the folder and ID, keep the metadata and cite source revisions.
2. Describe current actors, trigger, evidence, decisions, exceptions and systems. Separate proposed changes and mark unknowns as `Open question:`. Use system and integration IDs in front matter.
3. Add `evidence.md` or `gap-analysis.md` from its template only when detail justifies it. Link optional files. Use a Mermaid fence or nearby `workflow.mmd` when helpful.
4. Keep secrets and personal data out. Run `npm run indexes` and `npm run check`.
