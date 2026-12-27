---
id: release-check
owner: Example release team
status: draft
last-reviewed: 2026-12-25
system_refs: [register]
integration_refs: [register-read]
capability_refs: [check-release]
---

# Review a release candidate

Source DEMO-1 revision 1. On request the coordinator signs in, selects the product and build, reads the [review](../../integrations/register/contract.md) and compares the build ID with the candidate. The owner reviews the finding and records a disposition separately.

```mermaid
flowchart TD
    A[Select candidate] --> B[Read register]
    B --> C{Access granted?}
    C -->|No| D[Report execution error]
    C -->|Yes| E[Compare review and build]
    E --> F[Owner decides]
```

See the [acceptance criteria](../../requirements/review.md) and [automation gaps](gap-analysis.md).
