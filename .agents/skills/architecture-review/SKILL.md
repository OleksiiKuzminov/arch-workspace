---
name: architecture-review
description: Review a design or RFC against requirements, alternatives, operational risks and decision authority.
---

# Architecture review

1. Identify the revision under review, scope, stakeholders, requirements and prior decisions. List evidence gaps.
2. Trace the normal case and a failure through systems and trust boundaries. Check permissions, data retention, replay, human review, availability, cost, observability and rollback against the same criteria for all options. Compare the design with its quality targets and its threat list (`templates/threat-model.md`), and report either one as an evidence gap when the design needs it and it is missing.
3. Rank findings by impact and likelihood. For each give a source, consequence, corrective action, owner role and measurable retest. Distinguish blocking issues from suggestions.
4. Use `templates/review.md` in `architecture/reviews/`. List the reviewed design, requirements and decisions in the reference fields. Recommend proceed, revise or investigate. Keep acceptance with the owner and link decisions. Run `npm run indexes` and `npm run check` after edits.
