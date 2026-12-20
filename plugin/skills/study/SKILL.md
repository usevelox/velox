---
name: study
description: Velox stage 3, Study. Reads a ticket (pasted text or a file) and the relevant code in every configured repo, explains the ticket to the developer in plain words (kind of work, what the writer wants, today vs after, where, done when) and checks they understand it, then lists candidate questions for the Clarify stage. Use when the user says "study this ticket", "/velox:study", or pastes a task to understand before planning.
argument-hint: "<#issue number, issue URL, ticket text, or path to a file>"
---

# /velox:study — understand the task before touching code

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
- `velox.json` for this project: run `node "${CLAUDE_PLUGIN_ROOT}/scripts/check-config.js"` to
  locate and summarise it. If none exists, stop and tell the user to run `/velox:setup`.

- `.velox/notes.md` in the project folder, if it exists: lessons from earlier tasks on this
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
   Write `.velox/tasks/<task>/task.json` with the mode (passed on by Work, named by the user, or
   asked now) and `startedAt` (the current time, ISO 8601), as described in
   `${CLAUDE_PLUGIN_ROOT}/docs/modes.md`.
   Save the ticket as `.velox/tasks/<task>/ticket.md`, unchanged, in the format given in
   `${CLAUDE_PLUGIN_ROOT}/docs/task-files.md` (any secret value in it is replaced, never kept).
   **Then mark the ticket as started, before anything else is discussed**, so the reviewer and
   the team see it is being worked on (`${CLAUDE_PLUGIN_ROOT}/docs/visibility.md`, "Started"):
   - `tickets.source` `browser` and `tickets.writeBack` `link` or `status`: the *status* step of
     `${CLAUDE_PLUGIN_ROOT}/skills/portal/SKILL.md` to *Started*, unless it is already there.
   - `tickets.source` `github` and `tickets.writeBack` `link` or `status`: run
     `node "${CLAUDE_PLUGIN_ROOT}/scripts/tickets-github.js" board <number> start` from the project
     folder. It moves the issue on each project board that holds it to that board's "in
     progress" status; an issue on no board is left as it is. If it answers `needsPermission`,
     tell the developer once per project, in plain words, that GitHub needs their one-time
     approval before Velox can move issues on project boards, with the `how` command to run
     themselves (it opens GitHub in their browser), and note in `.velox/notes.md` that they were
     told, so later tasks do not repeat it. Carry on either way.
   - Otherwise (a pasted ticket, `writeBack` `none`): nothing.
   Record what was there before in `task.json` as `"started": { "where": "portal" | "board",
   "from": "<previous status, per board for GitHub>" }`, so it can be put back. Say it in one line
   ("Moved to In Progress so the team sees you've started"). A task that resumes is already
   started: skip this.
3. **Find the code with the reader helper** (`${CLAUDE_PLUGIN_ROOT}/docs/helpers.md`): call
   `velox:reader` with the task folder, every repo in `velox.json` (name and path) and the lessons
   from `.velox/notes.md` that bear on the task. It writes `.velox/tasks/<task>/code-map.md` and
   answers in a few lines. Read `code-map.md`; open a code file yourself only to check one point
   the explanation depends on. Do not search the repos in this conversation: that is what keeps
   it small. If the map misses something the study needs, call the reader again one effort level
   higher, naming what is missing. Record the run with `tuning.js record` when the study is written.
4. Write `.velox/tasks/<task>/study.md` under the project folder, with these sections:
   - **In plain words**: the explanation of the ticket for a developer who may not know the
     feature, the writer or the reason behind it. No class names, no jargon; short lines:
     - *Kind of work*: bug fix (something worked, or should work, and does not), improvement
       (something that exists works better or differently), new feature, or cleanup (no
       visible change). Add the clue in the ticket or code that shows it ("the ticket says it
       worked last week, so it is a bug").
     - *What the writer wants, and why*: Velox's reading of the intention, starting with "Most
       likely". Never present it as fact; say what in the ticket points to it.
     - *Today*: what a user sees or can do now, from the code (or the bug as described).
     - *After*: what they will see or can do when this is done.
     - *Where*: the screens or places a user meets it, then the parts of the code, in words.
     - *Done when*: how anyone can tell it is finished.
   - **What will change** (per repo, per layer)
   - **Relevant code** (file paths, one line each on why; from `code-map.md`)
   - **Rules and edge cases found** in the ticket or code
   - **Candidate questions for Clarify** (numbered; each with the choices you see and your
     recommendation first)
   - **Risks / larger than it looks?** (say plainly if the task is bigger than described or
     depends on unfinished work)
   Append a Study entry to `.velox/tasks/<task>/log.md` (format in the same document).
5. In chat, show the **In plain words** section as written (it may take more than five lines),
   then at most three short lines: how big it really is (as described / bigger, and why in a few
   words), the main risk if any, and the path of `study.md`. Do not repeat the questions in chat:
   the Clarify stage asks them one prompt at a time with choices. Do not start implementing.
6. **Check the developer understands the ticket** (`hands-on` and `hybrid`; in `auto` skip this,
   the explanation stays in `study.md` and Report's closing summary links it). Ask with the
   question prompt, rules in `${CLAUDE_PLUGIN_ROOT}/docs/questions.md`: "Is this ticket clear
   to you? Clarify's questions only make sense once it is." Choices:
   - "Clear, go on (Recommended)".
   - "Explain it more simply": explain again in chat, in fewer, plainer words, with an everyday
     example of a user meeting it (as long as it needs), then ask again.
   - "Show me where this is": name each place with the file and line and say in one line what
     happens there; if the project's app is already running on this machine, offer to open the
     page in Velox's browser. Then ask again.
   - "This reading looks wrong": ask what they understand differently (they type it), fix the
     study, show the corrected **In plain words**, and ask again.
   "Ask again" always means the pop-up, in the same message as the explanation, with the gist in
   one sentence in its question ("Is it clear now? In short: ..."): never "say 'go on' when this
   is clear". A typed question or request ("clarify even more"), also one typed after closing the
   pop-up, gets its answer in chat, then the same pop-up check. Stop after the developer says it is
   clear. Record the outcome in the Study entry of `log.md` ("Developer confirmed the ticket is
   clear", or what was corrected). With no one to answer (a headless run), skip the check and say
   so in the log.
7. Continue with the Clarify stage now: read and follow
   `${CLAUDE_PLUGIN_ROOT}/skills/clarify/SKILL.md` for this task folder, unless the user asked
   for the study alone. Clarify flows on into Plan, which waits for the user's approval before Implement.
