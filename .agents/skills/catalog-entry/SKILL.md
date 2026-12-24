---
name: catalog-entry
description: Turn a documented capability or procedure into a catalog YAML entry and flag missing inputs, calls, gates, or evidence. Use when adding or updating catalog/*.yaml. Don't use for system cards or workflow narratives.
---

# Catalog entry

1. Read `templates/catalog-entry.yaml` and `catalog/schema.json`.
2. Write `catalog/<capability-id>.yaml`.
3. Update `catalog/catalog.yaml` with the id, name, and status.
4. Flag gaps: missing inputs, external calls, human gates, or evidence.
5. Use system ids from `docs/systems/catalog.md` when systems are named.
6. Run `npm run validate-catalog` if Node dependencies are installed.
7. Do not invent runtime needs or side effects.
