---
name: workspace-health
description: Diagnose documentation health, trace dependencies and prioritize corrections before an architecture decision or during scheduled maintenance.
---

# Workspace health

1. Read AGENTS.md and [the health guide](references/maintenance.md). Run `npm run health` and inspect `reports/health.md`, the JSON findings and `reports/dependencies.mmd`. It writes only to the ignored `reports/` folder, so a read-only diagnosis can run it. Keep fictional findings separate.
2. Run `npm run workspace:doctor`. Check each conflict against approved sources. Use `impact-analysis` to identify owners and tests for each high-impact change. Treat manual links as leads.
3. For an architecture decision, review the affected evidence before recommending acceptance. Use `docs-review` to check prose and diagrams. Flag unsupported assumptions and decisions needing reconsideration.
4. Only when repairs are requested, use `npm run fix` for generated artifacts and inspect the diff. Never refresh dates, accept decisions, close questions or change readiness automatically.
5. Present blocking errors first, then warnings and informational reminders. The report lists question IDs only, so quote each open question from its page. Include record links, responsible roles, actions and retests. State which external checks were unavailable.
