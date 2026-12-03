---
name: study
description: Flux stage 3, Study. Reads a ticket (pasted text or a file) and the relevant code in every configured repo, then posts a restatement of what will change and lists candidate questions for the Clarify stage. Use when the user says "study this ticket", "/flux:study", or pastes a task to understand before planning.
argument-hint: "<ticket text, or path to a file containing it>"
---

# /flux:study — understand the task before touching code

## Inputs
- The ticket: the argument text, or the contents of the file it points to. If neither, ask for it.
- `flux.json` for this project: run `node "${CLAUDE_PLUGIN_ROOT}/scripts/check-config.js"` to
  locate and summarise it. If none exists, stop and tell the user to run `/flux:setup`.

## Rules
- **Later comments override the description.** If the ticket carries comments or replies from
  a lead or reviewer, the newest instruction wins; the original description is background.
  Restate the task from the latest instructions.
- No fabrication: if a field name, rule or expected behaviour is not in the ticket or the code,
  it becomes a question, never a guess.
- Read, do not change. This stage writes only its own notes.

## Steps
1. Read the whole ticket: title, description, every comment, attachments named in it.
2. Derive a short task id and slug (e.g. `142-recurring-schedules`): from an explicit id if the
   ticket has one, else from the title.
3. For each repo in `flux.json`, find the code the task touches. Prefer a read-only exploration
   subagent for wide searches; read the key files yourself. Note entry points, data models,
   existing tests, and anything that already does part of the job.
4. Write `.flux/tasks/<id>-<slug>/study.md` under the project folder, with these sections:
   - **Task, in plain words** (2–4 sentences, no class names)
   - **What will change** (per repo, per layer)
   - **Relevant code** (file paths, one line each on why)
   - **Rules and edge cases found** in the ticket or code
   - **Candidate questions for Clarify** (numbered; each with the choices you see and your
     recommendation first)
   - **Risks / larger than it looks?** (say plainly if the task is bigger than described or
     depends on unfinished work)
5. Post the same restatement in chat, shorter, and end with the numbered candidate questions.
   Do not start implementing.
