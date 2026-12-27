---
name: docs-review
description: Check architecture documents, source traceability, metadata, diagrams, generated indexes and catalog consistency.
---

# Documentation review

1. Read the changed documents and `AGENTS.md`. Verify approved references, separate proposals from observations and flag unowned open questions.
2. Run `npm run check`. Report stale generated indexes, broken links, missing metadata, invalid Mermaid, duplicate IDs and invalid capability references. Never disclose a secret value or paste raw log lines containing credentials.
3. Inspect unstructured references and compare implementation claims against the cited source. Verify an owner authorized any approval or readiness change.
4. For each changed claim, compare subject, revision, scope, units, exclusions and obligation against the linked workflow, system, contract, capability, decision and diagram. Compare read versus write, authentication, retries, evidence requirements and decision authority. Distinguish an intentional proposal from a contradiction in the same scope. Quote only approved minimal evidence with file and section. Flag unknowns and nominate an owner and retest. Use knowledge-sync for source changes.
5. Report findings with paths, impact and retests. Keep the review read-only.
