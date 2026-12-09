---
name: report
description: Velox stages 9 and 10, Report and Learn. Writes a one-page, plain-language feature report with before/after/how-to-test diagrams into the project's features folder, updates its index, drafts the ticket status comment, and keeps project lessons in .velox/notes.md for future tasks. Runs after Ship; use alone when the user says "/velox:report" or "write the report".
argument-hint: "[task folder name, default: the most recently shipped task]"
---

# /velox:report — the readable record of the feature, and what to remember

## Inputs
- `velox.json` via `node "${CLAUDE_PLUGIN_ROOT}/scripts/check-config.js"`: `report.featuresDir`
  (relative to the project folder) and `report.diagrams`.
- The task folder: the argument, else the task shipped most recently. Read `ticket.md`,
  `study.md`, `decisions.md`, `plan.md`, `log.md` and any `pr-<repo>.md`
  (files described in `${CLAUDE_PLUGIN_ROOT}/docs/task-files.md`).
- Report works at any point after Implement; if the task was not shipped, say so in the report's
  status line.

## Rules
- **Write for a lead or a tester, not a programmer.** Plain language, one page, readable in two
  minutes. No class names or code unless a tester needs them (an endpoint, a setting).
- Only facts from the task files. Nothing invented; if something is unknown, leave it out.
- Never put a secret value in the report or the notes.
- **Follow the folder's own conventions.** If the features folder already holds reports or an
  index in another layout (naming, sections, index format), match them instead of the layout below.
- The report is the developer's record, not part of the change: never stage or commit it, and do
  not suggest committing it.
- This stage writes only the report, the index, the notes file and its log entry. It does not
  touch code, commits or pull requests.

## Steps
Steps 1 to 3 run in the writer helper (`${CLAUDE_PLUGIN_ROOT}/docs/helpers.md`): call
`velox:writer` with the task folder, the features folder, whether diagrams are on, the notes
file, and this file's path (`${CLAUDE_PLUGIN_ROOT}/skills/report/SKILL.md`). It answers with the
report path, the index change, the lessons and the status comment text. Do not re-read the
report here; steps 4 onward use its answer.

1. **Report**: write `<featuresDir>/<task>.md`:
   ```markdown
   # <feature title in plain words>
   Ticket: <id and title, link if any, or "untracked"> · Date: <YYYY-MM-DD>
   Status: <draft PR | PR open | pushed, no PR | committed locally | not shipped> — <PR links>
   <if shipped without passing checks: one line saying so and why>

   ## What changed
   <3-5 sentences: what someone can do now that they could not before, and why it was needed>

   ## Before and after
   <two small diagrams (see Diagrams), or one sentence each if report.diagrams is false>

   ## How to test
   1. <step> → <what you should see>
   <then a small flowchart of the same steps if report.diagrams is true>

   ## Decisions taken
   - <each decision from decisions.md, one line, in plain words>

   ## Not included
   - <out-of-scope items from plan.md, or "Nothing">

   ## Ticket status comment (ready to paste)
   > <2-3 lines: done, where the PR is, how to test>
   ```
2. **Index**: add or update one row in `<featuresDir>/INDEX.md` (create it with a heading and
   table if missing): `| <date> | [<title>](<task>.md) | <ticket> | <status> |`. Newest first.
   Update the row in place if the task is already listed.
3. **Learn**: read `<project folder>/.velox/notes.md` (create it with the heading
   `# Velox notes for this project` if missing). From this task's log, add only lessons a future
   task on this project would need and could not easily see from the code: a check that needs
   something running first, a fix that took several rounds and why, a convention the user asked
   for, a part of the code that misleads. One line each:
   `- <lesson> (<task>, <YYYY-MM-DD>)`. Update or remove a line this task proved wrong; never
   duplicate. Often there is nothing to add: then add nothing.
4. **Ticket write-back**: when `tickets.source` is `github` and `tickets.writeBack` is `status`,
   write the status comment to `.velox/tasks/<task>/status-comment.md` and post it with
   `node "${CLAUDE_PLUGIN_ROOT}/scripts/tickets-github.js" comment <issue number> <that file>`.
   The comment is in the developer's voice and never mentions Velox
   (`${CLAUDE_PLUGIN_ROOT}/docs/visibility.md`). When `tickets.source` is `browser` and
   `tickets.writeBack` is `status`, post the same comment, with the PR link and how to test,
   through the *comment* step of `${CLAUDE_PLUGIN_ROOT}/skills/portal/SKILL.md`. Otherwise post nothing.
5. **Cost and memory**: record the writer's run (`tuning.js record`). Run
   `node "${CLAUDE_PLUGIN_ROOT}/scripts/cost.js" "<project folder>" <task>` and keep its `line`.
   Append a Report entry to the task's `log.md`: report path, index updated, lessons added (count
   and one-line each), and the cost line. End it with `- Task complete.` when the task was shipped.
6. In chat, at most four lines: the report path, the lessons added (or none), the cost line,
   and that the task is complete (or what is still pending).
7. In `auto` and `hybrid` tasks, then add the closing summary from
   `${CLAUDE_PLUGIN_ROOT}/docs/modes.md`: "Questions I answered for you", one short line each
   (question → answer), how the plan was approved, and any pause; in `auto`, first one line on
   what the ticket was (from `study.md` "In plain words"). Put the same list in the Report entry
   of `log.md`.
8. If services Velox started are still running (`node "${CLAUDE_PLUGIN_ROOT}/scripts/services.js" status "<project folder>"`
   shows `startedByVelox`), say so in one line with their addresses and that "stop the servers"
   stops them.
9. In every mode, if `decisions.md` lists assumptions to confirm, end with them under "To confirm
   with the ticket's writer", one line each (they are also in the PR's "Points to confirm").

## Diagrams
Use Mermaid code blocks (```` ```mermaid ````), which GitHub and most Markdown viewers draw.
- Only `flowchart LR` or `sequenceDiagram`. At most 8 nodes per diagram.
- **Before** and **After** show the same journey (a user's action or a request's path) so the
  difference is visible at a glance; highlight what is new in the After diagram with a
  `classDef new` style.
- **How to test** is a flowchart of the test steps ending in the expected result.
- Put every label in double quotes, and avoid `()`, `[]`, `{}` and `;` inside labels so the
  diagram always renders.
