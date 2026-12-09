---
name: implement
description: Velox stage 6, Implement. Writes the code of an approved plan.md on a new local feature branch in each repo it touches, stays inside the ticket's scope, leaves the changes uncommitted, then runs Verify. Use after the plan is approved, or when the user says "/velox:implement" or "implement the plan".
argument-hint: "[task folder name, default: the most recently approved plan]"
---

# /velox:implement — write the approved change

## Inputs
- `velox.json`: run `node "${CLAUDE_PLUGIN_ROOT}/scripts/check-config.js"` to locate it. If none
  exists, stop and tell the user to run `/velox:setup`.
- The task folder under `<project folder>/.velox/tasks/`: the argument if given, else the folder
  whose `plan.md` was approved most recently. Task files are described in
  `${CLAUDE_PLUGIN_ROOT}/docs/task-files.md`.
- `plan.md` must say `Status: approved`. If not, stop and run the Plan stage
  (`${CLAUDE_PLUGIN_ROOT}/skills/plan/SKILL.md`) instead. Read `decisions.md` and `study.md` too.

## Rules
- Every question to the user follows `${CLAUDE_PLUGIN_ROOT}/docs/questions.md`: it says why it is
  asked, and its last choice is "I don't get this question, explain it".
- **The plan is the scope.** Change only what `plan.md` lists. Small necessary extras (an import,
  a type the new code needs) are fine and go in the log. Anything bigger, or a plan that turns out
  wrong, stops the work: ask with the question prompt (`AskUserQuestion`) whether to update the
  plan, carry on as planned, or stop. Unrelated bugs you see go in the log as notes, never fixed.
- **No commits.** Leave every change uncommitted; the Ship stage commits after the user approves.
- **Never discard work.** No `git reset --hard`, `git checkout -- <path>`, `git restore`,
  `git clean`, `git stash` or deleting files the plan does not name.
- **Secrets.** Never open, print or edit files under `secrets.paths`. If the change needs a new
  secret, add only its name and where it lives (env var, file path, keychain item) to config or
  docs, and tell the user.
- Follow the repo's existing style and patterns (naming, structure, error handling, tests).
- Do not edit `velox.json` unless the plan lists it.
- **Auto mode** (`task.json`): if the code turns out to need a `modes.sensitive` path or a file
  deletion the approved plan did not list, pause: notify and ask, as in
  `${CLAUDE_PLUGIN_ROOT}/docs/modes.md`.

## Steps
1. **Prepare each repo the plan touches**, in the plan's order:
   - `git status --porcelain`. If anything is uncommitted that Velox did not make, stop and ask the
     user what to do with it; never stash or discard it.
   - If the branch named in the plan exists, switch to it (a re-run). Otherwise create it:
     in `pr` or `branch-only` mode, fetch the base as the repo's bound account (command in
     `${CLAUDE_PLUGIN_ROOT}/docs/accounts.md`; plain `git fetch origin <base>` when the repo has no
     binding) then
     `git switch --no-track -c <branch> origin/<base>` (no upstream yet: Ship sets it when it
     pushes, so a push can never land on the base); in `local-only` or `patch` mode, or when there is no
     remote, `git switch -c <branch> <base>`. If the base cannot be fetched, say so and ask.
   - Study marked the ticket as started already (`task.json` "started"). Only if it did not (for
     example a task begun before this rule), do it now as Study describes.
2. **Write the code with the builder helper** (`${CLAUDE_PLUGIN_ROOT}/docs/helpers.md`): call
   `velox:builder` with the job "implement the plan", the task folder, and each repo's name, path
   and branch, at the effort `tuning.js get` gives (with `--large` for a large plan). It follows
   "Order of work" in `plan.md`, including the automated tests, and answers with the files it
   changed. The rules above bind it too; its own instructions repeat them.
   - If it answers `DECISION NEEDED:`, ask the developer with the question prompt (update the
     plan / carry on as planned / stop, or the choices it gives), record the answer in
     `decisions.md`, and call it again with the answer. In `auto`, the pause rules of
     `${CLAUDE_PLUGIN_ROOT}/docs/modes.md` apply.
   - Check its work cheaply: `git -C <repo> status --short` per repo, and confirm the files match
     the plan. Do not read the whole diff here; Ship shows it.
3. **Verify**: read and follow `${CLAUDE_PLUGIN_ROOT}/skills/verify/SKILL.md` for this task.
   Verify runs the checks, fixes failures within scope, and writes its own log entry.
4. **Remember**: record the builder's run (`tuning.js record`, start and final effort, the final
   one including Verify's fix rounds).
5. **Log**: append an Implement entry to `log.md`: branch per repo, files changed and added, any
   small extras, notes on unrelated problems seen, and any point where the plan was changed.
6. In chat, post at most four short lines: branch per repo, files changed, Verify's result.
7. If Verify passed, continue with the Ship stage: read and follow
   `${CLAUDE_PLUGIN_ROOT}/skills/ship/SKILL.md` for this task, unless the user asked to stop before
   shipping (its commit approval is the next gate). If Verify did not pass, stop: the changes
   stay uncommitted on the branch.
