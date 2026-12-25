# Onboarding checks

## Doctor

Run `npm run workspace:doctor` from the repository root with installed dependencies. It reads local files only. Report incomplete topics, missing project files, invalid configuration and absent client configuration paths. An untouched starter is a valid uninitialized workspace. A pending topic is a gap, not a failed build.

Inspect the following manually. Never install dependencies, update files or connect to a server during diagnosis. When commands are unavailable, explain what remains unverified.

- Check the project summary against the cited source revisions. Identify conflicts, stale review dates and changes since the last decision.
- Check stakeholder authority, outstanding questions, source IDs, ordered plan IDs and owners. Link recommendations to deliverables and a completion test.
- Compare the tool matrix with available local clients and configuration. Separate missing, configured and live-verified integrations. Report recommendations in priority order with evidence and next action.

## After initialization or update

1. Inspect the diff for unexpected settings, lost manual content, credentials, personal data or raw source material. Do not print sensitive lines.
2. Run `npm run indexes` after documentation changes, then `npm run workspace:doctor` and `npm run check`. Fix any errors introduced by your edits. Report existing issues separately.
3. A repeated run with identical answers should produce no diff. Do not advance review dates solely because the skill ran. Report the next unresolved topic or first backlog item.
