---
id: release-check-gap
owner: Example release team
status: draft
last-reviewed: 2026-12-25
---

# Automation assessment

| Step | Disposition | Evidence | Action |
| --- | --- | --- | --- |
| Sign in | stays manual | [Interactive access](../../systems/register.md) | Resolve [Q1](../../open-questions.md) |
| Match build | assisted | [Rule](../../requirements/review.md) | Test wrong-product and stale records |
| Release decision | stays manual | [Scope](../../context.md) | Keep the owner gate |

Recommendation for [check-release](../../../catalog/check-release.yaml) is adapter-required. Preserve manual recovery on denial and keep retries disabled pending evidence.
