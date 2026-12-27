---
id: release-check-gap
owner: Example release team
status: draft
last-reviewed: 2026-12-25
---

# Automation assessment

| # | Manual step | Disposition | Rationale | Depends on | Open questions |
| --- | --- | --- | --- | --- | --- |
| 1 | Sign in | stays manual | The register offers only [interactive access](../../systems/register.md) | Workload identity | [Q1](../../open-questions.md) |
| 2 | Match build | assisted | The [rule](../../requirements/review.md) is exact. Test wrong-product and stale records first | Step 1 | |
| 3 | Release decision | stays manual | The [release owner](../../context.md) keeps this authority | Step 2 | |

Recommendation for [check-release](../../../catalog/check-release.yaml) is adapter-required. Preserve manual recovery on denial and keep retries disabled pending evidence.
