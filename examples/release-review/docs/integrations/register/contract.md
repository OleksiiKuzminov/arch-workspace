---
id: register-read
owner: Example release team
status: draft
last-reviewed: 2026-12-25
system_refs: [register]
source_refs: [{id: DEMO-1, revision: "1"}]
facts: {register.review.access: read}
---

# Read a review

Fictional source DEMO-1 revision 1. A coordinator looks up product and build in the [register](../../systems/register.md) and receives completion state and a record reference. Missing rows give no evidence. Denial ends the operation.

Proposed adapter v1 uses a scoped read. No writes or automatic retries. Record the request ID, build and outcome without storing the response body. Access and timeout budget remain unverified.

[Current sequence](sequence.mmd)
