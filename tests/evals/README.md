# Evaluation

Measures whether the workspace and its skills are worth their cost. Run it by hand before a release that changes `AGENTS.md`, a skill or a template. It is not part of `npm test`, and new projects don't receive it.

An agent works through a made-up project in five new conversations: setup notes, a workflow, options for a decision, the decision with a changed rule, and 15 questions that must be answered from the documents alone. The notes contain traps, such as a contact's name, an access token, two different estimates and a decision that is not made yet.

| Comparison | Runs for three repetitions |
| --- | --- |
| The workspace against an empty folder with one line of instructions | 30 |
| The workspace with and without `init-workspace`, `workflow-doc` and `impact-analysis`, each on the step that needs it | 9, because the other half is shared with the first comparison |

## Run it

You need Claude Code or Antigravity, signed in. The runs use your plan's limits and wait when a limit is reached.

1. Check out the version to test in a separate folder, and run `npm ci --ignore-scripts` there.
2. `node tests/evals/run.mjs <results folder> --model <name> --starter <that folder>`. Finished steps are kept, so you can stop it and start it again.
3. `node tests/evals/score.mjs <results folder> --judge <name>`. A second model, preferably a stronger one, lists the problems in the documents. It is not told which setup it sees.

Put the results folder next to this repository. Claude Code ignores `CLAUDE.md` in some temporary folders, and `npm test` copies everything inside the repository.

## Read the results

- Count a difference only when all three runs of one side beat all three of the other.
- The judge is not exact. Two passes over the same documents differ by one problem in about a third of the runs, so let it score twice before you trust a small difference.
- Without a skill, `AGENTS.md`, the templates and the checks are still there. The skills comparison shows only what the skill adds to them.
- Change the notes or the questions only between evaluations, never between the runs that you compare.
