---
name: integration-spec
description: Draft an integration contract from an OpenAPI file, schema, or observed calls, including auth pattern, retries, and audit output. Use when documenting how this project talks to another system. Don't use for system cards or ADRs.
---

# Integration spec

1. Read `templates/integration-spec.md`.
2. Write `docs/integrations/<system-id>/contract.md`. If one system has several APIs, use `docs/integrations/<system-id>/<api-id>/`.
3. Link `openapi.yaml`, `schema.json`, or `asyncapi.yaml` when those files exist.
4. Add `sequence.mmd` as Mermaid when a sequence is known.
5. Record auth patterns only. Never write tokens or credentials.
6. Include the parent system ID in `system_refs` and use a distinct contract ID. Run `npm run indexes` and `npm run check`.
7. Mark unknowns as `Open question:`.
