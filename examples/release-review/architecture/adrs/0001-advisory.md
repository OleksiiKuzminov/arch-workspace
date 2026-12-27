---
id: ADR-0001
owner: Example release team
status: proposed
last-reviewed: 2026-12-25
date: 2026-12-25
deciders: []
---

# ADR-0001: Start with advisory replay

## Context and problem statement

The team wants to assess a read-only assistant. The [review](../reviews/pilot.md) leaves access to the register unresolved. What can be tested before [Q1](../../docs/open-questions.md) is answered?

## Considered options

- Continued manual review
- Synthetic replay
- Live service

## Decision outcome

Chosen option: "Synthetic replay", because it tests outcome handling without live reads. This is a proposal and waits for the release owner.

### Consequences

- Good: no live access is needed
- Bad: it cannot verify production identity, so revisit it after Q1 and owner review

## Pros and cons of the options

- Continued manual review: no new risk, but it shows nothing about the assistant
- Synthetic replay: covers all four outcomes, but only on made-up records
- Live service: tests real access, but depends on permissions that nobody has confirmed

## Links

- [Spike](../spikes/replay.md) and [proposal](../design/pilot.md)
