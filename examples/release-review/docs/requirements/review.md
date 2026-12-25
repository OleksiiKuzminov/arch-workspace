---
id: req-review
owner: Example release team
status: draft
last-reviewed: 2026-12-25
workflow_refs: [release-check]
system_refs: [register]
---

# Match review evidence to the exact build

Source DEMO-1 revision 1, [context](../context.md). A completed review for the same product and build gives a positive finding. An explicit incomplete review gives a negative finding. Missing or mismatched evidence is inconclusive. A denied read is an execution error with no finding.

Verify all four outcomes against fixed synthetic records. No case may approve or release a build.
