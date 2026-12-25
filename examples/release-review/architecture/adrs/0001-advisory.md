---
id: ADR-0001
owner: Example release team
status: proposed
last-reviewed: 2026-12-25
date: 2026-12-25
deciders: []
---

# Start with advisory replay

The [review](../reviews/pilot.md) leaves access unresolved. Choose between continued manual review, synthetic replay and a live service. Proposed choice is replay because it tests outcome handling without live reads. It cannot verify production identity. Revisit after Q1 and owner review.
