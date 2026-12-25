---
name: automation-readiness
description: Assess whether a documented manual capability can run unattended, including identity, dependencies, evidence and safe retries.
---

# Automation readiness

1. Read the capability, workflow, integrations and approved implementation references at a fixed revision. Inspect supplied source as text. Never invoke the check.
2. Build an evidence table covering execution mode, human judgment, identity, network, local state, tools, inputs, outputs, model use, determinism, time limits, side effects, idempotency, retry safety and audit references. Mark missing facts unknown.
3. Rehearse wrong scope, missing evidence, denied access, timeouts, duplicate work and partial writes. Describe what is recorded and which steps require manual recovery.
4. Recommend unassessed, manual-only, adapter-required, pilot-ready or production-ready. Cite blockers, owner roles, minimal changes, acceptance tests and rollback. Keep the current readiness value until a human authorizes the change.
5. Link a short assessment from the workflow or use `templates/gap-analysis.md`. Use `catalog-entry` for requested catalog changes.
