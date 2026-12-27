---
name: rfc-writer
description: Draft an architecture RFC or design proposal comparing options, risks, rollout and implementation handoff before committing to decisions.
---

# RFC writer

1. Run `workspace-health` first and read `templates/rfc.md`, `architecture/design/README.md`, linked requirements, spikes, workflows, systems, integrations and capabilities.
2. Write `architecture/design/<id>.md` with a stable `id`, accountable `owner`, `status: draft` and today's `last-reviewed` date. Reference related IDs in `requirement_refs`, `spike_refs`, `workflow_refs`, `system_refs`, `integration_refs`, `capability_refs` and `decision_refs`.
3. State the problem, measurable goals, explicit non-goals, proposed design and concrete alternatives using shared evaluation criteria. Keep facts cited to approved revisions and label proposals and `Open question:` items clearly.
4. Cover operational risks, security and access boundaries, failure recovery, staged rollout, verification tests, rollback triggers and implementation handoff owners. Copy the targets of the linked requirements into the quality targets table, and when the design crosses a trust boundary, handles sensitive data or uses an AI model, list its threats in `architecture/design/<id>-threats.md` from `templates/threat-model.md`. Add a nearby Mermaid diagram (`.mmd` or fenced `mermaid`) when helpful.
5. Keep status `draft` until reviewed with `architecture-review` and approved by the accountable human. Record accepted trade-offs as separate ADRs via `adr-writer`. Run `npm run indexes` and `npm run check`.
