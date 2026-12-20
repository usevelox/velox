# Modes: how much the developer is involved in a task

Every task runs in one of three modes, chosen when the task starts and kept in
`.velox/tasks/<task>/task.json`:
```json
{ "mode": "hybrid", "chosen": "2026-12-06", "startedAt": "2026-12-06T09:30:00Z", "branches": { "<repo name>": "<branch>" } }
```
Study creates it (`startedAt` lets Report estimate what the task cost); Plan fills in `branches`. The git guard reads it: in `auto` and `hybrid` it does
not ask before a commit on the task's own branch. Every other git rule (protected branches,
secret paths, no force, no AI attribution where forbidden) holds in every mode.

| Mode | The developer | Velox alone |
|---|---|---|
| `hands-on` | answers every question, approves the plan, approves every commit | the work between those gates |
| `hybrid` | answers only the big questions, approves the plan | the routine questions, code, checks, commits, push, PR, report |
| `auto` | reviews the pull request at the end | everything, choosing the recommended answer at every gate |

All modes run in the same chat, in front of the developer.

## Choosing the mode
When a task starts (Work, after the ticket is picked; or Study, when started directly), ask with
the question prompt "How do you want to run this task?" with the three modes. Put
`modes.default` from `velox.json` first and mark it "(Recommended)"; when that is `ask`, put
`hybrid` first. Skip the question when the user already named a mode (e.g. "in auto mode").
In a run with no one to ask, use `modes.default`, or `hands-on` when that is `ask`.

## Big questions (hybrid asks these; auto answers them itself)
The developer may not know an answer: big questions offer "I don't know, ask the writer" (the
task waits for the writer's reply); routine ones take Velox's likely answer, listed to confirm later.

A question is big when the answer changes what users see or can do, the task's scope, stored data
or its shape, security or permissions, or something hard to undo. Everything else (naming, where
code lives, which existing pattern to follow, edge-case wording) is routine.

## Answering for the developer
When Velox answers a question itself (auto: all of them; hybrid: the routine ones), it takes its
recommended choice and records it in `decisions.md` under **Decided by Velox (<mode> mode)**, one
line each with the reason, so the developer can read and overrule every one.

## When auto mode pauses
Auto mode stops, notifies the developer, and asks with the question prompt before going on when:
- **checks still fail** after Verify's three rounds, or a tool is missing;
- **the plan is bigger than the ticket**: it changes far more than the ticket describes, or a repo
  the ticket does not involve;
- **unmerged work needed**: the ticket depends on another branch or PR that is not merged into
  the base yet;
- **sensitive areas**: the plan or the code touches a path matching `modes.sensitive` in
  `velox.json` (migrations, CI files, auth and permission code by default), or deletes a file.

Hybrid pauses the same way at Verify (it is already asking for the plan).

## Pull request
`hands-on` and `hybrid` follow `git.pr.draft`. `auto` follows `modes.autoPrDraft` (default
`false`: ready for review).

## The closing summary (auto and hybrid)
At the end, Report adds to its chat summary a short list headed "Questions I answered for you":
each question in a few words and the answer chosen, then "Plan approved by you" or "Plan approved
automatically", and any pause and how it was resolved. In auto mode it starts with one line on
what the ticket was (kind of work and the writer's likely intent, from `study.md`) so the
developer understands it before reviewing the PR. In every mode it ends with the assumptions to
confirm with the writer, if any. The same list goes into the Report entry
of `log.md`.

## Review rounds
When a reviewer sends work back, every mode asks twice: the list of what to do about the comments,
and the replies before they are posted (`${CLAUDE_PLUGIN_ROOT}/skills/review/SKILL.md`).

## Notifications
At each moment the developer is needed or a task ends, run
`node "${CLAUDE_PLUGIN_ROOT}/scripts/notify.js" "<title>" "<one line>"` from the project folder
(it uses macOS, Windows or Linux notifications, or a terminal bell, and is silent when
`notify.machine` is false). Moments: questions waiting, plan waiting for approval, an auto-mode
pause, checks failing, the pull request opened, and a review list or replies waiting. Title: the task folder name. Never put a
secret or code in the message.
