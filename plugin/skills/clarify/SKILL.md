---
name: clarify
description: Flux stage 4, Clarify. Takes the candidate questions from a task's study.md, settles the ones the code can answer, asks the user only the judgment calls through the question prompt, and writes decisions.md. Use after /flux:study, or when the user says "/flux:clarify" or "ask me the questions for this task".
argument-hint: "[task folder name, default: the most recently studied task]"
---

# /flux:clarify — settle the open questions before planning

## Inputs
- `flux.json`: run `node "${CLAUDE_PLUGIN_ROOT}/scripts/check-config.js"` to locate it. If none
  exists, stop and tell the user to run `/flux:setup`.
- The task folder under `<project folder>/.flux/tasks/`: the argument if given, else the folder
  whose `study.md` changed most recently. If several are equally likely, ask which one with the
  question prompt. If the folder has no `study.md`, stop and tell the user to run `/flux:study`.
- Read `study.md` fully, and `decisions.md` if it already exists (earlier answers stand unless
  the user changes them; do not ask them again).

## Rules
- **Ask only what needs the user's judgment**: product behaviour, scope, priorities, wording or
  naming users will see, trade-offs between valid approaches, anything the ticket leaves open.
- **Settle the rest yourself from the code**: which library, which existing pattern, where a
  thing already lives, what a function currently does. Read the code to answer; cite the file.
  If the code does not settle it, it is a judgment question after all.
- **Never ask about Flux's own mechanics**: branch names, commit format, ticket ids of untracked
  tasks and the git policy are already set by `flux.json` and the Plan stage. Drop such questions.
- No fabrication: never answer a judgment question on the user's behalf, and never present a
  guess as something the code shows.
- Ask with Claude Code's question prompt (the `AskUserQuestion` tool), never as a wall of text in
  chat. At most four questions per prompt, two to four choices each. Put your recommendation
  first and label it "(Recommended)". Each choice's description says what it means for the
  work in a few words. The user can always type their own answer instead.
- Each question must stand on its own: the user sees only the prompt, not the study. Name the
  thing being decided in the question itself and, in a few words, why it matters for this task.
- Follow `${CLAUDE_PLUGIN_ROOT}/docs/questions.md`: plain words, and an "Explain this to me" choice when a term or its
  effect may be unclear (explain with an example from this ticket, then ask again).
- Read, do not change code. This stage writes only `decisions.md` and its log entry.

## Mode
Read the mode from `task.json` (`${CLAUDE_PLUGIN_ROOT}/docs/modes.md`):
- `hands-on`: as below, every judgment call goes to the user.
- `hybrid`: ask the user only the **big** questions; answer the routine ones yourself.
- `auto`: ask nothing; answer every question with your recommendation.
Questions you answer go under "Decided by Flux (<mode> mode)" in `decisions.md`, one line each
with the reason. When you ask, notify first:
`node "${CLAUDE_PLUGIN_ROOT}/scripts/notify.js" "<task>" "<n> questions are waiting for you"`.

## Steps
1. Sort the study's candidate questions into **settled from the code** and **judgment calls**.
   Settle the first group now by reading the code.
2. Order the judgment calls by impact (scope and behaviour first, details last) and group
   related ones. Ask them through the question prompt, a few per prompt.
3. If anything was settled from the code, add one question to the last prompt: "I settled these
   from the code: <one short clause each>. Keep them?" with the choices "Keep all
   (Recommended)" and "Change one". If the user picks "Change one" or types a correction,
   ask which and record their answer instead.
4. If an answer opens a new question that blocks planning, ask it in one more prompt. Do not
   go round more than twice; anything still unclear after that goes under "Still open".
5. Write `.flux/tasks/<task>/decisions.md`:
   ```markdown
   # Decisions: <task folder name>
   Date: <YYYY-MM-DD>

   ## Decided by the user
   1. <question in plain words>: **<answer>**. <what it means for the work, one line>

   ## Decided by Flux (<mode> mode)
   1. <question>: **<answer>**. <why this was the recommendation, one line>

   ## Settled from the code (the user may overrule)
   1. <question>: **<answer>** (`<file path>`)

   ## Scope changes
   <anything the answers added to or removed from the task, or "None">

   ## Still open
   <questions that still block planning, or "None">
   ```
   Append a Clarify entry to `log.md` (format in `${CLAUDE_PLUGIN_ROOT}/docs/task-files.md`).
6. In chat, post at most three short lines: how many questions were decided, any scope
   change, and the path of `decisions.md`.
7. If "Still open" is "None", continue with the Plan stage now: read and follow
   `${CLAUDE_PLUGIN_ROOT}/skills/plan/SKILL.md` for this task folder, unless the user asked
   for Clarify alone. Otherwise stop and say what must be answered first.

## When the question prompt is unavailable
In a run with no one to answer (a headless session, a scheduled run), do not guess the questions
the mode says the user must answer (all of them in `hands-on`, the big ones in `hybrid`). Write
`decisions.md` with the settled answers and every judgment call under "Still open", say that
Clarify is waiting for answers, and stop.
