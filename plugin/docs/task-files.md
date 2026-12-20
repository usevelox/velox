# The task folder

Every task Velox works on gets one folder: `<project folder>/.velox/tasks/<task>/`, where `<task>` is
`<id>-<slug>` with a ticket id, or the slug alone without one. Each stage writes its own file
there, so someone who never saw the chat can follow the whole task.

| File | Written by | Holds |
|---|---|---|
| `ticket.md` | Study | The ticket exactly as given, with its id, title and where it came from |
| `code-map.md` | Study (reader helper) | Where the ticket lives in the code, the data it touches, the tests, rules found in the code |
| `study.md` | Study | The ticket in plain words (kind of work, the writer's likely intent, today vs after, where, done when), the code it touches, candidate questions |
| `decisions.md` | Clarify | The user's answers, what the code settled, what Velox assumed, what waits for the ticket's writer, what is still open |
| `writer-questions.md` | Clarify | The message to the ticket's writer, in the developer's voice, when the developer could not answer a big question (only then) |
| `plan.md` | Plan | Changes per repo, order of work, test plan, risks; its `Status:` line |
| `log.md` | every stage | The running record of what Velox did, in plain language |
| `pr-<repo>.md` | Ship | The pull request description per repo |
| `review-<n>.md` | Review | Round n after a reviewer sent the work back: each comment, what is done about it, and its `Status:` line (waiting for approval, approved, done) |
| `review-<n>.json`, `ticket-review-<n>.md`, `replies-<n>.json`, `reviews.json` | Review | The comments as read, the approved replies, and which comments are already answered |
| `screens/` | Verify | Screenshots of the change tried in the running app (only when the project has an app) |

Outside the task folder, Report writes `<featuresDir>/<task>.md` and `<featuresDir>/INDEX.md`
(the feature reports, default `features/` in the project folder) and keeps
`<project folder>/.velox/notes.md`, the lessons every later task reads.
`<project folder>/.velox/run/` holds what Verify started (`state.json`) and each service's output
(`<name>.log`), so Velox stops only what it started, and the full output of each check
(`check-<repo>-<verb>.log`). `<project folder>/.velox/tuning.json` remembers how hard each helper
needed to think in this project (`${CLAUDE_PLUGIN_ROOT}/docs/helpers.md`).

## `ticket.md`
```markdown
# <ticket id, or "untracked"> — <ticket title>
Source: <pasted in chat | file <path> | <ticket system and link>>
Saved: <YYYY-MM-DD>

<the ticket text, unchanged: description, then every comment with its author and date if given>
```
Never put a secret value in it. If the ticket itself contains a password, token or key, replace
the value with `[removed by Velox]` and say so in the log.

## `log.md`
Append only: never rewrite earlier entries. Each stage adds one entry when it finishes (or
stops), newest at the bottom:
```markdown
## <YYYY-MM-DD HH:MM> <Stage> — <done | stopped | waiting for the user>
- <what was done, one plain sentence per line>
- Ran `<command>` in <repo>: passed | failed (<short reason>)
- Fixed: <what failed, why, what was changed>
- Next: <the next stage, or what the user must do>
```
Write it for a reviewer, not a machine: no raw logs, no stack traces longer than one line.
Create the file with the heading `# Log: <task>` if it does not exist yet. Use the local time (for example from
`date "+%Y-%m-%d %H:%M"`, or `Get-Date -Format "yyyy-MM-dd HH:mm"` in PowerShell).
