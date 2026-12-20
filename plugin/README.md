# Velox plugin

Runs a developer task from ticket to pull request, with human gates, an enforced git policy and
no secrets in the plugin. See `docs/development.md` at the repository root for the full design.

## What is inside
- `skills/work` — `/velox:work` proposes your next GitHub issue (you pick) and runs the whole cycle on it.
- `skills/status` — `/velox:status` shows every task: waiting for you, in progress, done (with PR links).
- `skills/portal` — `/velox:portal teach` makes the recipe for a web portal with no API; Work, Study, Implement, Ship and Report then use it.
- `skills/detect` — `/velox:detect on|off|status|now`: a background job checks for new tickets every N minutes in working hours and notifies you (never starts work).
- `skills/setup` — `/velox:setup` writes `velox.json` for a project folder (repos, verbs, git policy, secret refs).
- `skills/study` — `/velox:study <ticket>` restates the task and lists questions; writes `.velox/tasks/<task>/study.md`,
  then runs on into Clarify and Plan.
- `skills/clarify` — `/velox:clarify` settles what the code can answer, asks the rest with choices; writes `decisions.md`.
- `skills/plan` — `/velox:plan` writes `plan.md` and waits for approval, then runs on into Implement.
- `skills/implement` — `/velox:implement` codes the approved plan on a local feature branch, uncommitted, then runs Verify.
- `skills/verify` — `/velox:verify` runs each repo's build/lint/test verbs and fixes what the change broke (three rounds at most).
- `skills/ship` — `/velox:ship` commits once per repo (approved), pushes, opens a draft PR on GitHub, links multi-repo PRs.
- `skills/review` — `/velox:review` answers a reviewer: one approved list, fixes as a new commit on the same PR, approved replies where each comment was written (`scripts/reviews-github.js`, `lib/reviews.js`).
- `skills/report` — `/velox:report` writes the one-page feature report with Mermaid diagrams and the index, and keeps project lessons in `.velox/notes.md`.
- `skills/sign-in` — `/velox:sign-in` signs in to the developer's own test app with a login from the project, after one Allow/Deny question (`scripts/sign-in.js`, `lib/logins.js`, `lib/signin-page.js`, `docs/test-accounts.md`).
- `docs/task-files.md` — the task folder: `ticket.md`, `study.md`, `decisions.md`, `plan.md`, `log.md`.
- `hooks/git-guard.js` — PreToolUse hook on Bash: denies git commands outside the project's policy,
  denies staging secret paths, asks before each commit when configured. Inert where no `velox.json` exists.
- `scripts/detect.js`, `scripts/check-config.js` — stack detection and config check used by the skills.
- `scripts/tickets-github.js` — list, read and comment on GitHub issues as the bound account.
- `docs/modes.md` — hands-on, hybrid and auto modes, when auto pauses, the closing summary.
- `scripts/notify.js` — a notification on macOS, Windows or Linux at each moment Velox needs you.
- `docs/visibility.md` — nothing Velox posts names Velox; write-back modes; working files kept out of git.
- `scripts/accounts.js`, `docs/accounts.md` — which logged-in account pushes each repo; bound once, used per command.
- `agents/` — the helpers (reader, builder, runner, browser, writer) that do the heavy work and answer in a few lines; `docs/helpers.md`, `scripts/tuning.js`, `scripts/cost.js`.
- `lib/migrate.js`, `scripts/migrate.js` — moves a project set up under the old name Flux to Velox's names, once.
- `lib/` — shared config loader and the pure policy function; `tests/` — `node --test` (from the plugin folder).

## Install
```bash
claude plugin install velox --marketplace usevelox/velox
```
or `/plugin install velox --marketplace usevelox/velox` inside a session. Needs Node.js 18+ on the PATH.

## Try it locally without installing
```bash
claude --plugin-dir /path/to/velox/plugin
```
Then `/velox:setup` in a project folder, and `/velox:study "<ticket text>"`.

## Known gaps of the git guard
It classifies command strings. It cannot see inside scripts, `bash -c "..."`, aliases, or git
invoked by other tools. It is a strong guard rail for the agent's own shell commands, not a
server-side branch protection; keep both.
