---
name: adr-writer
description: Draft a MADR architecture decision record from a design discussion and update the ADR index. Use when a choice has trade-offs. Don't use for RFCs that are still exploring options without a decision, or for workflow docs.
---

# ADR writer

1. Read `templates/adr.md` and `architecture/adrs/README.md`.
2. Use the next unused ADR number.
3. Write `architecture/adrs/NNNN-<short-title>.md`.
4. Keep status `proposed` unless the user accepts the decision.
5. Update the index table in `architecture/adrs/README.md`.
6. Do not invent deciders or outcomes the user did not state.
