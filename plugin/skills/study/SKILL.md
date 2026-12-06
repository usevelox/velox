---
name: study
description: Flux stage 3, Study. Reads a ticket (pasted text or a file) and the relevant code in every configured repo, then posts a restatement of what will change and lists candidate questions for the Clarify stage. Use when the user says "study this ticket", "/flux:study", or pastes a task to understand before planning.
argument-hint: "<#issue number, issue URL, ticket text, or path to a file>"
---

# /flux:study — understand the task before touching code

## Inputs
- The ticket, from the argument:
  - `#142`, `owner/name#142` or a GitHub issue URL: run
    `node "${CLAUDE_PLUGIN_ROOT}/scripts/tickets-github.js" get <that reference>` from the project
    folder. Its output (the issue and every comment) is the ticket, and is saved as `ticket.md`
    as it is. The issue number is the ticket id.
  - When `tickets.source` is `browser`: a ticket id or a portal address. Follow the *read* step
    of `${CLAUDE_PLUGIN_ROOT}/skills/portal/SKILL.md`; its text is saved as `ticket.md`.
  - A path to a file: the file's contents.
  - Otherwise: the argument text. If there is no argument, ask for the ticket.
- `flux.json` for this project: run `node "${CLAUDE_PLUGIN_ROOT}/scripts/check-config.js"` to
  locate and summarise it. If none exists, stop and tell the user to run `/flux:setup`.

- `.flux/notes.md` in the project folder, if it exists: lessons from earlier tasks on this
  project. Apply them, and mention in the study any that bear on this task.

## Rules
- **Later comments override the description.** If the ticket carries comments or replies from
  a lead or reviewer, the newest instruction wins; the original description is background.
  Restate the task from the latest instructions.
- No fabrication: if a field name, rule or expected behaviour is not in the ticket or the code,
  it becomes a question, never a guess.
- Read, do not change. This stage writes only its own notes.

## Steps
1. Read the whole ticket: title, description, every comment, attachments named in it.
2. Name the task folder. With an explicit ticket id: `<id>-<slug>` (e.g. `142-recurring-schedules`).
   Without one: the slug alone, 3–5 words from the title (e.g. `health-endpoint-build-version`), and
   the study says the task is untracked. Never invent an id from the title.
   Write `.flux/tasks/<task>/task.json` with the mode (passed on by Work, named by the user, or
   asked now) as described in `${CLAUDE_PLUGIN_ROOT}/docs/modes.md`.
   Save the ticket as `.flux/tasks/<task>/ticket.md`, unchanged, in the format given in
   `${CLAUDE_PLUGIN_ROOT}/docs/task-files.md` (any secret value in it is replaced, never kept).
3. For each repo in `flux.json`, find the code the task touches. Prefer a read-only exploration
   subagent for wide searches; read the key files yourself. Note entry points, data models,
   existing tests, and anything that already does part of the job.
4. Write `.flux/tasks/<task>/study.md` under the project folder, with these sections:
   - **Task, in plain words** (2–4 sentences, no class names)
   - **What will change** (per repo, per layer)
   - **Relevant code** (file paths, one line each on why)
   - **Rules and edge cases found** in the ticket or code
   - **Candidate questions for Clarify** (numbered; each with the choices you see and your
     recommendation first)
   - **Risks / larger than it looks?** (say plainly if the task is bigger than described or
     depends on unfinished work)
   Append a Study entry to `.flux/tasks/<task>/log.md` (format in the same document).
5. In chat, post at most five short lines: the task in one sentence; how big it really is
   (as described / bigger, and why in a few words); how many questions wait for Clarify; the
   main risk if any; the path of `study.md`. Do not repeat the questions or the file in chat:
   the Clarify stage asks them one prompt at a time with choices. Do not start implementing.
6. Continue with the Clarify stage now: read and follow
   `${CLAUDE_PLUGIN_ROOT}/skills/clarify/SKILL.md` for this task folder, unless the user asked
   for the study alone. Clarify flows on into Plan, which waits for the user's approval before Implement.
