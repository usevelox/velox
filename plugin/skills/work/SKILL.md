---
name: work
description: Velox's main command. Picks the next ticket (Select: proposes the best few of the user's open issues and lets them choose), then runs the whole cycle on it: Study, Clarify, Plan, Implement, Verify, Ship, Report. Use when the user says "/velox:work", "work on the next ticket" or "what should I work on".
argument-hint: "[#issue number, issue URL or ticket text to skip selection]"
---

# /velox:work — take the next ticket from start to pull request

## Inputs
- `velox.json` via `node "${CLAUDE_PLUGIN_ROOT}/scripts/check-config.js"`. If none exists, stop and
  tell the user to run `/velox:setup`.
- An argument, if given, is the ticket: skip Select and go to Study with it.

## Select (stage 2)
- **Work that was sent back comes first.** Run
  `node "${CLAUDE_PLUGIN_ROOT}/scripts/reviews-github.js" list` from the project folder (any ticket
  source), and for a portal take the *returned* tickets of its list. Put them at the top of the
  question, the oldest first and recommended: label "Sent back: <short title>", description who
  commented and how many comments. If the developer picks one, do not ask the mode: read and follow
  `${CLAUDE_PLUGIN_ROOT}/skills/review/SKILL.md` for it instead of Study. A `problems` entry is one
  line to the developer, never a reason to stop.
- **`tickets.source` is `github`**: run
  `node "${CLAUDE_PLUGIN_ROOT}/scripts/tickets-github.js" list --limit 4` from the project folder.
  It returns the open issues matching `tickets.filter` (by default: assigned to the user), best
  first: priority label, then milestone due date, then oldest.
  - None: say there is nothing assigned and stop (offer to take a pasted ticket instead).
  - Otherwise ask with the question prompt (`AskUserQuestion`, rules in `${CLAUDE_PLUGIN_ROOT}/docs/questions.md`), one question: "Which issue next?",
    one choice per issue, the first labelled "(Recommended)". Each choice's label is
    `#<number> <short title>`; its description gives priority, milestone and age in a few words.
    The user may type another number instead.
  - In the same prompt, ask the mode (second question), as described in
    `${CLAUDE_PLUGIN_ROOT}/docs/modes.md`.
  - Skip any issue that already has a task folder under `.velox/tasks/` with a log ending
    `Task complete.`, and say so if that empties the list.
- **`tickets.source` is `browser`** (a web portal): follow the *list* step of
  `${CLAUDE_PLUGIN_ROOT}/skills/portal/SKILL.md`, then ask "Which ticket next?" and the mode in one prompt, the same way
  as for GitHub (not-started tickets first). If the recipe is missing, run its *teach* step first.
- **`tickets.source` is `manual`**: ask the user to paste the ticket or give a file path, and
  ask the mode as described in `${CLAUDE_PLUGIN_ROOT}/docs/modes.md`.

## Then
Run the Study stage with the chosen ticket and mode: read and follow
`${CLAUDE_PLUGIN_ROOT}/skills/study/SKILL.md`. Each stage hands on to the next (Clarify, Plan,
which waits for approval, Implement, Verify, Ship, which asks before each commit, Report).
If a task folder for the chosen issue already exists, continue from its last finished stage
(read its `log.md`) instead of starting over.

## Stopping before any code
If the developer stops the task before Implement has written code (it is not theirs, not now,
waiting on something else), and `task.json` shows Velox marked the ticket as started, ask once with
the question prompt: "Move <ticket> back to <previous status>? The team currently sees it in
progress." with "Move it back (Recommended)" and "Leave it in progress". To move it back: the
portal's status step with the previous status (the recipe's *not started* status), or
`tickets-github.js board <number> set "<previous status>"`. Log the answer.

## Rules
- Nothing Velox posts or names mentions Velox; see principle "Invisible to others" in
  `${CLAUDE_PLUGIN_ROOT}/docs/visibility.md`.
- Selecting writes nothing to the ticket system; the chosen ticket is marked as started by Study,
  first thing, before any question.
