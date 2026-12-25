---
id: rfc-replay
owner: Example release team
status: draft
last-reviewed: 2026-12-25
---

# Offline replay proposal

[Spike](../spikes/replay.md) suggests a fixture replay. The team would run the four synthetic cases through a read adapter and compare with independent owner labels. The adapter returns advisory findings only.

Developer handoff: implement the [contract](../../docs/integrations/register/contract.md) against fixtures, test a duplicate request and prove zero writes. The release owner checks the results. Stop on any unsupported positive, discard the trial and retain manual review. Resolve [Q1](../../docs/open-questions.md) before considering live access.
