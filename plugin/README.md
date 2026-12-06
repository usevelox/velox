# Flux plugin

Runs a developer task from ticket to pull request, with human gates, an enforced git policy and
no secrets in the plugin. See the project README one level up for the full design.

## This slice (v0.9)
- `skills/work` — `/flux:work` proposes your next GitHub issue (you pick) and runs the whole cycle on it.
- `skills/status` — `/flux:status` shows every task: waiting for you, in progress, done (with PR links).
- `skills/portal` — `/flux:portal teach` makes the recipe for a web portal with no API; Work, Study, Implement, Ship and Report then use it.
- `skills/detect` — `/flux:detect on|off|status|now`: a background job checks for new tickets every N minutes in working hours and notifies you (never starts work).
- `skills/setup` — `/flux:setup` writes `flux.json` for a project folder (repos, verbs, git policy, secret refs).
- `skills/study` — `/flux:study <ticket>` restates the task and lists questions; writes `.flux/tasks/<task>/study.md`,
  then runs on into Clarify and Plan.
- `skills/clarify` — `/flux:clarify` settles what the code can answer, asks the rest with choices; writes `decisions.md`.
- `skills/plan` — `/flux:plan` writes `plan.md` and waits for approval, then runs on into Implement.
- `skills/implement` — `/flux:implement` codes the approved plan on a local feature branch, uncommitted, then runs Verify.
- `skills/verify` — `/flux:verify` runs each repo's build/lint/test verbs and fixes what the change broke (three rounds at most).
- `skills/ship` — `/flux:ship` commits once per repo (approved), pushes, opens a draft PR on GitHub, links multi-repo PRs.
- `skills/report` — `/flux:report` writes the one-page feature report with Mermaid diagrams and the index, and keeps project lessons in `.flux/notes.md`.
- `docs/task-files.md` — the task folder: `ticket.md`, `study.md`, `decisions.md`, `plan.md`, `log.md`.
- `hooks/git-guard.js` — PreToolUse hook on Bash: denies git commands outside the project's policy,
  denies staging secret paths, asks before each commit when configured. Inert where no `flux.json` exists.
- `scripts/detect.js`, `scripts/check-config.js` — stack detection and config check used by the skills.
- `scripts/tickets-github.js` — list, read and comment on GitHub issues as the bound account.
- `docs/modes.md` — hands-on, hybrid and auto modes, when auto pauses, the closing summary.
- `scripts/notify.js` — a notification on macOS, Windows or Linux at each moment Flux needs you.
- `docs/visibility.md` — nothing Flux posts names Flux; write-back modes; working files kept out of git.
- `scripts/accounts.js`, `docs/accounts.md` — which logged-in account pushes each repo; bound once, used per command.
- `lib/` — shared config loader and the pure policy function; `tests/` — `node --test` (from the plugin folder).

## Install
```bash
claude plugin install flux --marketplace useflux/flux
```
or `/plugin install flux --marketplace useflux/flux` inside a session. Needs Node.js 18+ on the PATH.

## Try it locally without installing
```bash
claude --plugin-dir /path/to/flux/plugin
```
Then `/flux:setup` in a project folder, and `/flux:study "<ticket text>"`.

## Known gaps of the git guard
It classifies command strings. It cannot see inside scripts, `bash -c "..."`, aliases, or git
invoked by other tools. It is a strong guard rail for the agent's own shell commands, not a
server-side branch protection; keep both.
