---
name: requirements-analysis
description: Extract functional requirements, measurable quality constraints and unresolved questions from approved material.
---

# Requirements analysis

1. Read `docs/context.md` and approved sources. Identify actors, boundaries, desired outcomes, constraints and conflicts. Label each statement by evidence type and cite the source revision.
2. Separate functional behavior from quality targets, and name the quality for each target as `templates/requirement.md` lists them. For each requirement identify priority, owner role, conditions, observable result, verification method and exceptions. Never invent thresholds.
3. Record blocking questions once in `docs/open-questions.md` and reference their IDs. Link system and workflow IDs when available.
4. Use `templates/requirement.md` under `docs/requirements/`. Preserve draft status until reviewed. Run `npm run indexes` and `npm run check` after edits.
