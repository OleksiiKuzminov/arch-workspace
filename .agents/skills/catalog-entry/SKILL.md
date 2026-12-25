---
name: catalog-entry
description: Create or revise a capability YAML record from a workflow, retaining explicit unknowns and evidence.
---

# Catalog entry

1. Read `catalog/README.md`, the schema, source documents and `templates/catalog-entry.yaml`. Save `catalog/<id>.yaml`.
2. Link source revisions and workflow, system, integration and decision IDs. Include each called system in system_refs. Keep documentation maturity and automation readiness independent.
3. Record inputs, outputs, gates, runtime, authentication pattern, failure handling and evidence. Keep unresolved behavior unknown and list the open questions. Never assume a write is safe to retry.
4. Use `automation-readiness` for a recommendation. Only apply a human-approved status. Run `npm run indexes` and `npm run check`.
