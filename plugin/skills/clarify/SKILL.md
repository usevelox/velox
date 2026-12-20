---
name: clarify
description: Velox stage 4, Clarify. Takes the candidate questions from a task's study.md, settles the ones the code can answer, asks the user only the judgment calls through the question prompt, and writes decisions.md. Use after /velox:study, or when the user says "/velox:clarify" or "ask me the questions for this task".
argument-hint: "[task folder name, default: the most recently studied task]"
---

# /velox:clarify — settle the open questions before planning

## Inputs
- `velox.json`: run `node "${CLAUDE_PLUGIN_ROOT}/scripts/check-config.js"` to locate it. If none
  exists, stop and tell the user to run `/velox:setup`.
- The task folder under `<project folder>/.velox/tasks/`: the argument if given, else the folder
  whose `study.md` changed most recently. If several are equally likely, ask which one with the
  question prompt. If the folder has no `study.md`, stop and tell the user to run `/velox:study`.
- Read `study.md` fully, and `decisions.md` if it already exists (earlier answers stand unless
  the user changes them; do not ask them again).

## Rules
- **Ask only what needs the user's judgment**: product behaviour, scope, priorities, wording or
  naming users will see, trade-offs between valid approaches, anything the ticket leaves open.
- **Settle the rest yourself from the code**: which library, which existing pattern, where a
  thing already lives, what a function currently does. Answer from `code-map.md`; for what it
  lacks, ask `velox:reader` all such questions in one call (`${CLAUDE_PLUGIN_ROOT}/docs/helpers.md`)
  rather than searching the repos here. Cite the file. If the code does not settle it, it is a
  judgment question after all.
- **Never ask about Velox's own mechanics**: branch names, commit format, ticket ids of untracked
  tasks and the git policy are already set by `velox.json` and the Plan stage. Drop such questions.
- No fabrication: never answer a judgment question on the user's behalf, and never present a
  guess as something the code shows.
- Ask with Claude Code's question prompt (the `AskUserQuestion` tool), never as a wall of text in
  chat and never as a lettered list to answer by code ("1A 2A 3A"), however the conversation
  went before (a long explanation in chat, a typed "go on", a closed pop-up). More than four
  questions means several prompts, one after another. At most four questions per prompt, two to four choices each. Put your recommendation
  first and label it "(Recommended)". Each choice's description says what it means for the
  work in a few words. The user can always type their own answer instead.
- Each question must stand on its own: the user sees only the prompt, not the study. Name the
  thing being decided in the question itself and, in a few words, why it matters for this task.
- Follow `${CLAUDE_PLUGIN_ROOT}/docs/questions.md`: plain words, and **every** question ends with
  the choice "I don't get this question, explain it" (ask a new question that explains itself, as
  rule 5 of that file says). With "I don't know, ask the
  writer" also present, a big question has room for two real choices; put any other option in
  the question text.
- **When the developer does not know the answer.** The developer may not know what the ticket's
  writer meant. Every **big** question (`${CLAUDE_PLUGIN_ROOT}/docs/modes.md`) that goes to the
  user carries the choice "I don't know, ask the writer" (it counts toward the four). On a
  routine question, an answer such as "I don't know" or "no idea" means: take your recommended
  choice and record it under "Assumed (confirm with the writer)". A "?" still means "explain".
- Read, do not change code. This stage writes only `decisions.md`, `writer-questions.md` and its
  log entry.

## Mode
Read the mode from `task.json` (`${CLAUDE_PLUGIN_ROOT}/docs/modes.md`):
- `hands-on`: as below, every judgment call goes to the user.
- `hybrid`: ask the user only the **big** questions; answer the routine ones yourself.
- `auto`: ask nothing; answer every question with your recommendation.
Questions you answer go under "Decided by Velox (<mode> mode)" in `decisions.md`, one line each
with the reason. When you ask, notify first:
`node "${CLAUDE_PLUGIN_ROOT}/scripts/notify.js" "<task>" "<n> questions are waiting for you"`.

## Steps
1. Sort the study's candidate questions into **settled from the code** and **judgment calls**.
   Settle the first group now by reading the code.
2. Order the judgment calls by impact (scope and behaviour first, details last) and group
   related ones. Ask them through the question prompt, a few per prompt, prompt after prompt
   until all are answered.
3. If anything was settled from the code, or decided by you from an earlier task or the
   project's notes, add one question to the last prompt (never a list in chat to object to): "I settled these
   from the code: <one short clause each>. Keep them?" with the choices "Keep all
   (Recommended)" and "Change one". If the user picks "Change one" or types a correction,
   ask which and record their answer instead.
4. If an answer opens a new question that blocks planning, ask it in one more prompt. Do not
   go round more than twice; anything still unclear after that goes under "Still open".
5. **Questions for the writer.** If the developer chose "I don't know, ask the writer" on any
   question, write `.velox/tasks/<task>/writer-questions.md`: one short message in the developer's
   own voice to the person who wrote the ticket (by the name the ticket shows, else "Hi"), that
   quotes the ticket line in doubt and asks each question with its likely choices, so the writer
   can answer in one line each. No mention of Velox, no tool talk. Show the message in chat ready
   to copy, then ask with the question prompt how to send it:
   - "I'll send it myself (Recommended)";
   - "Post it on the ticket for me", offered only when `tickets.source` is `github` (a comment on
     the issue, as the repo's bound account per `${CLAUDE_PLUGIN_ROOT}/docs/accounts.md`) or
     `browser` (the recipe's comment step in `${CLAUDE_PLUGIN_ROOT}/skills/portal/SKILL.md`).
     Post exactly the message shown, once, and log where it went.
   Those questions go under "Waiting for the writer" in `decisions.md`.
6. Write `.velox/tasks/<task>/decisions.md`:
   ```markdown
   # Decisions: <task folder name>
   Date: <YYYY-MM-DD>

   ## Decided by the user
   1. <question in plain words>: **<answer>**. <what it means for the work, one line>

   ## Decided by Velox (<mode> mode)
   1. <question>: **<answer>**. <why this was the recommendation, one line>

   ## Settled from the code (the user may overrule)
   1. <question>: **<answer>** (`<file path>`)

   ## Assumed (confirm with the writer)
   1. <routine question the developer could not answer>: **<Velox's likely answer>**. <why>

   ## Waiting for the writer
   1. <big question sent to the writer>: <the likely choices>. Sent: <by the developer | posted on the ticket>
   <or "None">

   ## Scope changes
   <anything the answers added to or removed from the task, or "None">

   ## Still open
   <questions that still block planning, or "None">
   ```
   Append a Clarify entry to `log.md` (format in `${CLAUDE_PLUGIN_ROOT}/docs/task-files.md`).
7. In chat, post at most three short lines: how many questions were decided, any scope
   change, and the path of `decisions.md`.
8. If "Still open" and "Waiting for the writer" are both "None", continue with the Plan stage
   now: read and follow `${CLAUDE_PLUGIN_ROOT}/skills/plan/SKILL.md` for this task folder,
   unless the user asked for Clarify alone. Otherwise stop, notify
   (`notify.js "<task>" "Waiting for the ticket writer"` when that is the reason), and say what
   must be answered first. The log entry's state is "waiting for the writer" in that case.

## When the writer replies
Clarify runs again when the task resumes (`/velox:work`, `/velox:clarify`, or the developer pastes
the reply). First look for the reply yourself: for a GitHub issue run `tickets-github.js get` and
read comments newer than `writer-questions.md`; for a portal, the recipe's *read* step. Otherwise
use what the developer pasted. Move each answered question from "Waiting for the writer" to
"Decided by the writer" (add that section, one line each with the answer), add the reply to
`ticket.md` under a "Replies" heading, and continue with Plan once nothing waits. If the developer
says to go on without the reply, take your recommended choice for each waiting question and move
it to "Assumed (confirm with the writer)".

## When the question prompt is unavailable
In a run with no one to answer (a headless session, a scheduled run), do not guess the questions
the mode says the user must answer (all of them in `hands-on`, the big ones in `hybrid`). Write
`decisions.md` with the settled answers and every judgment call under "Still open", say that
Clarify is waiting for answers, and stop.
