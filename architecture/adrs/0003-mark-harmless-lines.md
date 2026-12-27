---
id: ADR-0003
owner: Workspace maintainers
status: accepted
last-reviewed: 2026-12-26
date: 2026-12-26
deciders: [Workspace maintainers]
---

# ADR-0003: Let a marked line pass the secret check

## Context and problem statement

`npm run check` fails when a line looks like it holds a secret. Some lines only look that way, such as a sample key from a public guide or a commit ID after the word `token:`. Until now the only ways out were to reword the line or to leave the check failing. How can a harmless line pass without hiding a real secret?

## Decision drivers

- A real secret must still stop the check.
- Every exception stays visible to whoever reviews the change.
- It works in any text file and needs no setup.

## Considered options

- A mark on the line itself
- A separate file that lists the exceptions
- Better patterns only

## Decision outcome

Chosen option: "A mark on the line itself", because the reason and the exception stay together and show up in the same diff. A line that contains `not-a-secret` passes. Every run of the check names the file and line of each marked line that would otherwise fail. The owner approved this on 2026-12-26 in the project chat.

The check also accepts obvious placeholders in addresses without a mark, such as `<password>`, `${DB_PASSWORD}`, the word `password`, and an account like `guest:guest` on `localhost`.

### Consequences

- Good: a false alarm no longer blocks the work or pushes people to weaken the check.
- Bad: someone can mark a real secret. The list in the output and the review of the change are the only protection.
- Bad: a real password that is literally `password`, `changeme` or a similar word is no longer reported in an address.

An agent must ask a person before it adds the mark. [AGENTS.md](../../AGENTS.md) holds that rule.

## Pros and cons of the options

- **Mark on the line:** visible where it matters and moves with the text. It covers the whole line, not one value.
- **Separate file:** one place to review. It goes stale when lines move, and it is easy to forget.
- **Better patterns only:** nothing to misuse. No pattern can tell a commit ID from an old 40-character token.

## Links

- [ADR-0001](0001-record-architecture-decisions.md)
