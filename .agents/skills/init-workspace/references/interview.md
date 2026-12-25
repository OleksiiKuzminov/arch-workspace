# Interview guide

Start with a short summary of what is already known and where it came from. Ask one to three relevant questions per turn. Prefer the smallest question that unblocks a decision. A supplied brief may already answer an entire group.

| Topic ID | Questions to adapt |
| --- | --- |
| project | What is the project called? What outcome matters, at what phase, and what is out of scope? |
| role | What are you accountable for? Which deliverables and decisions are yours? |
| stakeholders | Which roles own systems, sign off and handle exceptions? |
| architecture | Which workflows, stack, infrastructure and integration boundaries exist today? What is proposed? |
| sources | Which approved repositories, wikis, trackers or standards are authoritative? Which revisions can we cite? |
| tools | Which clients and tools are already used? What task is currently difficult? |
| constraints | Which classifications, access limits, budgets and timing constraints apply? |
| conventions | Which standards, diagram formats and review practices should we use? |
| priorities | What must be delivered first? What evidence will show it is done? |

## Handling answers

- **Unknown** keeps the value null or the list empty and the topic in `onboarding.pending`. Add a question to the register only when it blocks a decision or a work item.
- **Skip** moves the topic from pending to `onboarding.skipped`. Do not ask again unless the user reopens it.
- **Discover automatically** uses approved sources in scope, starting locally. Report the evidence and confidence. Ask about ambiguity or material conflicts. Discovery grants no new access.
- **Confirmed** records the answer in its designated location, including a source or reporting role and date. Remove a topic from pending once its main question is answered. A detail that is still missing does not keep the topic pending. Preserve the difference between confirmed facts and recommendations.
- **Resume** reads pending topics and open questions. Revisit only unanswered or changed items. Skip previously completed groups. A changed answer supersedes an earlier one only when the change is clear.

For a short session, prioritize the outcome, role, constraints and next decision. Capture the remaining topics for later. Do not request tokens, personal details or raw internal documents.
