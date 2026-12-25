---
name: impact-analysis
description: Trace changes in a requirement, system, integration, decision or capability to downstream documents and tests.
---

# Impact analysis

1. Establish the baseline and proposed revision. Identify affected IDs and source changes.
2. Set HEALTH_BASE to the full baseline commit and run `npm run health` on the proposed commit. Trace the affected records in `reports/health.json` and `reports/dependencies.mmd`. For removals inspect the base graph too. Follow structured references in both directions. Search Markdown links, diagrams, requirements and ADRs for indirect dependencies. Distinguish verified links from suspected impact.
3. Return a table of affected IDs, changed behavior, evidence, owner roles and retests. Include access, stored evidence, compatibility, readiness, outstanding decisions and rollback.
4. When the user also asked to record the change, update the affected records in the same turn, before the final reply. When the change affects an accepted decision, keep its text and propose a new one.
5. Report missing references and stale approvals. Do not silently change statuses. Run `npm run check` and distinguish failed checks from checks that were unavailable.
