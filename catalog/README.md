---
id: catalog-index
owner: Workspace maintainers
status: draft
last-reviewed: 2026-12-25
---

# Capability catalog

One file describes a unit of work. Start with the [template](../templates/catalog-entry.yaml), assign a unique filename and matching `id`, then replace the name. See the [fictional example](../examples/release-review/catalog/check-release.yaml).

## Editing

1. Use `catalog/<id>.yaml`. Use letters, numbers, underscores and hyphens, beginning with a letter or number. The name `catalog.yaml` is reserved for the [generated index](catalog.yaml).
2. Reference document IDs in `workflow_refs`, `system_refs`, `integration_refs` and `decision_refs`. Include every called system. Use approved revision pointers in `source_refs`. Never include secret values or live evidence.
3. Use `unknown` until execution characteristics have been verified. Empty draft lists mean no items have been documented. Record gaps in `open_questions`.
4. Run `npm run indexes` from the repository root, review the result and run `npm run check`. The [schema](schema.json) and [validator](../tools/validate-catalog.mjs) enforce complementary rules.

## Two separate decisions

| Field | Values | Meaning |
| --- | --- | --- |
| `status` | `draft`, `reviewed`, `approved`, `retired` | Maturity of the documentation |
| `automation.readiness` | `unassessed`, `manual-only`, `adapter-required`, `pilot-ready`, `production-ready` | Suitability for unattended execution |

Review and approval require an owner, a real review date, a workflow, a source and resolved template placeholders. An approved manual process can remain manual indefinitely.

For either ready state, document approval, a pinned implementation (40-character lowercase commit or `sha256:` digest), inputs, outputs, failure handling and evidence. Resolve all blockers and questions. Record unattended execution, identity, side effects, determinism and runtime limits. Explicitly assess idempotency and retry safety. A false retry flag means automatic retries must stay disabled. Preserve any downstream human review.

Readiness is a recorded assessment. Human authorization and operational verification remain separate. Use the approved source reference for the decision and record any conditions in `automation.prerequisites`.

## Migrating an older copy

The former `ready` status is invalid. Review the original evidence with the owner and choose both fields explicitly. Fill the new reference, implementation, execution, review date and automation fields from the template. Recheck old default values for idempotency, side effects and determinism before using them.
