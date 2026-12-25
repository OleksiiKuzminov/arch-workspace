---
name: adr-writer
description: Draft a MADR architecture decision record from a design discussion and update the ADR index. Use when a choice has trade-offs. Don't use for RFCs that are still exploring options without a decision, or for workflow docs.
---

# ADR writer

1. Before recommending a decision, run the workspace-health skill and flag affected dependencies and unresolved evidence. Read `templates/adr.md` and `architecture/adrs/README.md`.
2. Use the next unused ADR number.
3. Write `architecture/adrs/NNNN-<short-title>.md`. List the IDs of the evidence it rests on in the reference fields.
4. Keep status `proposed` unless the user accepts the decision.
5. When the decision is accepted, update what it settles in the same turn: plan items, open questions, the next decision in `docs/context.md` and the proposed changes in the workflow.
6. Run `npm run indexes` and `npm run check`.
7. Do not invent deciders or outcomes the user did not state.
