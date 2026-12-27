---
id: ADR-0001
owner: Workspace maintainers
status: accepted
last-reviewed: 2026-12-25
date: 2026-12-24
deciders: [Workspace maintainers]
---

# ADR-0001: Record architecture decisions

## Context and problem statement

Architecture work produces choices with trade-offs. Without a durable record, later readers cannot tell why a path was chosen.

## Decision drivers

- Decisions should be reviewable in git
- The format should stay short enough to write during design
- Agents and humans should find the same index

## Considered options

- Record decisions only in chat or tickets
- Record decisions as MADR files in `architecture/adrs/`
- Record decisions in a long-form RFC only

## Decision outcome

Chosen option: "Record decisions as MADR files in `architecture/adrs/`", because the files stay next to the design docs, use the shared ADR template, and can be indexed.

### Consequences

- Good: each trade-off has a stable id and status
- Bad: authors must run `npm run indexes` after they add an ADR

## Pros and cons of the options

- Chat or tickets: easy to write, hard to find later
- MADR files: lightweight and reviewable
- RFC only: useful for a large design, heavy for a single choice

## Links

- Template: [`templates/adr.md`](../../templates/adr.md)
