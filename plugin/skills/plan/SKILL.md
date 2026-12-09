---
name: plan
description: Velox stage 5, Plan. Turns a task's study.md and decisions.md into plan.md (files per repo, approach, test plan, out of scope, risks) and waits for the user's approval before any code is written. Use after /velox:clarify, or when the user says "/velox:plan" or "plan this task".
argument-hint: "[task folder name, default: the most recently clarified task]"
---

# /velox:plan — agree how before writing code

## Inputs
- `velox.json`: run `node "${CLAUDE_PLUGIN_ROOT}/scripts/check-config.js"` to locate it. If none
  exists, stop and tell the user to run `/velox:setup`.
- The task folder under `<project folder>/.velox/tasks/`: the argument if given, else the folder
  whose `decisions.md` changed most recently. If several are equally likely, ask which one with
  the question prompt.
- `study.md` and `decisions.md` from that folder. If `decisions.md` is missing, run the Clarify
  stage first (`${CLAUDE_PLUGIN_ROOT}/skills/clarify/SKILL.md`). If its "Still open" or
  "Waiting for the writer" section lists anything, stop and say which questions block the plan
  (for the writer's: that the task resumes when the reply arrives, or when the developer says to
  go on without it).
- Decisions override the study wherever they differ.

## Rules
- **Ticket scope only.** Every change in the plan traces to the ticket or to a decision. Unrelated
  bugs or clean-ups you notice go under "Out of scope", never into the change list.
- Check the code the plan touches is still as the study says; the decisions may have moved the
  scope. Work from `code-map.md`; when the plan needs files or details the map lacks, ask
  `velox:reader` in one call (`${CLAUDE_PLUGIN_ROOT}/docs/helpers.md`) rather than searching the
  repos here. Name real files, not guesses. A new file is marked as new.
- Use the repo's own verbs from `velox.json` for the test plan; do not invent commands. If a verb
  is `null`, say so and say how the change will be checked instead.
- **Start from the base branch.** Work branches start from `git.base`. If the ticket depends on
  work that is not merged yet (another open PR), say so in "Risks" and ask the user (in `auto`
  mode this is a pause, see `${CLAUDE_PLUGIN_ROOT}/docs/modes.md`) whether to wait, build on
  that branch, or do the ticket without it. Never stack on an unmerged branch silently.
- Read, do not change code. This stage writes only `plan.md` and its log entry.

## Steps
1. Work out the branch name per repo from `git.branchPattern` in `velox.json`. If the task has
   no ticket id, drop the `{id}` part and the separator after it.
2. Write `.velox/tasks/<task>/plan.md`:
   ```markdown
   # Plan: <task folder name>
   Date: <YYYY-MM-DD>
   Status: waiting for approval

   ## In short
   <2-3 sentences: what will exist after this change that does not exist now>

   ## Changes
   ### <repo name> (branch `<branch>`)
   - `<file path>` (new|change): <what and why, one line>

   ## Order of work
   1. <step>; repos in the order they must change (e.g. backend before the client that calls it)

   ## Test plan
   - Automated: <tests to add or change, per repo>
   - Commands: <the repo's test / lint / build verbs that must pass>
   - By hand: <steps a reviewer follows to see it work, and what they should see>

   ## Out of scope
   <things noticed but not part of this task, or "None">

   ## Assumptions to confirm
   <each answer under "Assumed (confirm with the writer)" in decisions.md, one line; or "None">

   ## Risks
   <what could break, data or migration concerns, how to roll back; or "None">

   ## Size
   <repos touched, files changed or added, and whether that matches the ticket's size>
   ```
   Then record each repo's branch in `task.json` under `branches` (`{ "<repo name>": "<branch>" }`).
3. Append a Plan entry to `log.md` (format in `${CLAUDE_PLUGIN_ROOT}/docs/task-files.md`),
   status "waiting for the user".
4. In chat, post at most five short lines (no more): what changes in each repo, how many files, how it
   will be tested, the main risk, and the path of `plan.md`.
5. **Mode** (from `task.json`, see `${CLAUDE_PLUGIN_ROOT}/docs/modes.md`): in `auto`, approve the plan yourself unless it is
   bigger than the ticket or touches a `modes.sensitive` path or deletes a file; in that case, or
   in `hands-on` and `hybrid`, notify
   (`node "${CLAUDE_PLUGIN_ROOT}/scripts/notify.js" "<task>" "The plan is ready for your approval"`)
   and ask for approval with Claude Code's question prompt (the `AskUserQuestion` tool, rules in
   `${CLAUDE_PLUGIN_ROOT}/docs/questions.md`). The
   question names the task and says the plan is in `plan.md`. Choices:
   - "Approve (Recommended)": the plan is final.
   - "Change something": the user says what; revise `plan.md` and ask again.
   - "Back to questions": a decision was wrong; run Clarify again, then re-plan.
   - "Stop here": leave the plan as it is.
6. Add one line to `log.md` under the Plan entry with the user's choice (or "approved
   automatically, auto mode"). On approval, set
   `Status: approved <YYYY-MM-DD>` in `plan.md` and continue with the Implement stage: read and
   follow `${CLAUDE_PLUGIN_ROOT}/skills/implement/SKILL.md` for this task, unless the user asked
   for the plan alone. On "Stop here", set `Status: stopped` and stop.

## When the question prompt is unavailable
In a run with no one to approve, write `plan.md` with `Status: waiting for approval`, say so,
and stop. Never treat silence as approval. (In `auto` mode Velox approves the plan itself, as
above, unless one of the pause conditions holds.)
