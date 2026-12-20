# Velox

**Ticket to pull request inside Claude Code, with you approving at the points you choose.**

Velox is a Claude Code plugin. Give it a ticket, or let it pick your next one. It reads the ticket and the
code, explains the task back to you in plain words, asks only the questions the code cannot answer, plans,
writes the change, runs your project's own build, lint and tests, opens the pull request your git policy
allows, and writes a one-page report of what changed and how to test it.

It knows nothing about any one company, stack, ticket system or git host: all of that is per-project
configuration that Velox learns from your repos at setup.

> **Status: early.** Velox is used daily by its author on one real project. Expect rough edges, and read
> what it plans before you approve it.

## Install

You need Claude Code 2.1.292 or later and Node.js 18 or later on the PATH (Mac, Windows or Linux).

```bash
claude plugin install velox --marketplace usevelox/velox
```

On older Claude Code versions use the two-step form:

```bash
claude plugin marketplace add usevelox/velox
```

```bash
claude plugin install velox@usevelox
```

Then open Claude Code in your project folder and run `/velox:setup` once. Updates:
`claude plugin update velox@usevelox`.

## Use

| Command | What it does |
|---|---|
| `/velox:setup` | Learns the project: its repos, their build/test/lint/run commands, git rules, where tickets come from. Asks only what it cannot find out. Writes `velox.json`. |
| `/velox:work` | Proposes your next ticket, you pick, and it runs the whole cycle below. |
| `/velox:study <ticket>` | Starts the cycle on a given ticket: an issue number, a URL, a file, or pasted text. |
| `/velox:review` | A reviewer sent your work back: lists every comment with what it will do about it, you approve, it fixes on the same pull request and answers each comment. |
| `/velox:status` | Every task in the project: waiting for you, in progress, done (with PR links). |
| `/velox:portal teach` | Teaches Velox a ticket portal that has no API, once, by walking through it together in a browser. |
| `/velox:sign-in` | Signs in to your app on a local or test server with a login kept in the project, after one Allow/Deny question. |
| `/velox:detect on` | A background check, every few minutes in working hours, for new tickets and work a reviewer sent back. It notifies you and never starts work on its own. |

Each stage also runs alone: `/velox:clarify`, `/velox:plan`, `/velox:implement`, `/velox:verify`,
`/velox:ship`, `/velox:report`.

### The cycle

| Stage | What happens | Your part |
|---|---|---|
| Study | Reads the ticket, its comments and the relevant code, then explains the task: what kind of work, what the writer wants, today vs after, where, done when. | Confirm you understand it the same way |
| Clarify | Settles what the code can answer (and lists those answers so you can overrule them), then asks you only the judgment calls, as choices. Every question has an "explain it" choice. | Answer |
| Plan | Files per repo, approach, test plan, out of scope, risks. | **Approve** |
| Implement | Writes the change on a new feature branch, within the ticket's scope. | |
| Verify | Runs your repos' own build, lint and tests, starts the app if needed and tries the change in a browser with test accounts. Fixes failures, up to three rounds. | |
| Ship | Commits once per repo and opens a draft pull request, only as your git policy allows. | **Approve each commit** |
| Report | A one-page, plain-language report with before / after / how-to-test diagrams, a ready-to-paste ticket comment, and lessons kept for later tasks. | |

When a reviewer sends the work back, **Review** takes it from there: one list of fixes, questions and
push-backs for you to approve, a new commit on the same pull request, then replies you approve before
they are posted where each comment was written. What reviewers keep asking for is remembered for later tasks.

Pick a mode per task: **hands-on** (every question and gate), **hybrid** (only big questions and the
gates) or **auto** (runs through, still stops for anything sensitive).

### Where tickets come from

- **GitHub Issues**: assigned to you, filtered by labels.
- **A web portal with no API**: driven in a browser through a recipe you teach Velox once.
- **Pasted text or a file**: always works.

Jira, Azure DevOps and email are planned.

## Safety

- **Git policy, enforced by a hook.** You choose the mode: pull request from a feature branch, push a
  branch only, commit locally only, or a patch file that never touches the remote. A hook checks every shell
  command and refuses pushes to protected branches, force pushes, commits on protected branches and
  deleting them, and by default asks before every commit. It reads command text, so git run from inside a script is not
  seen; keep server-side branch protection on.
- **No secrets in the plugin.** Config refers to secrets by name (an environment variable, the keychain, a
  gitignored file). The hook refuses to stage your declared secret paths.
- **Claude never sees your passwords.** On your ticket portal and live sites, Velox opens the page and you
  sign in once; its browser remembers it. In your own app, on localhost or a test server, it uses test users
  from your seed and fixture files, or, after you allow it each time, a login from your secrets file: Velox's
  browser reads it and types it on your machine, and the password is hidden from everything Claude sees.
- **Invisible to your team.** Velox's name appears in no commit, branch, pull request or ticket comment.
  Everything goes out from your account, in your voice. Its working files (`.velox/`) stay out of git.

## Cost

Heavy work (reading code, writing it, running checks, driving the browser) runs in small helper agents that
answer the main conversation in a few lines, so the conversation stays small. Each helper's effort level
rises when it struggles and is remembered per project. Every report ends with an estimate of the task's tokens.

## Project files

Velox keeps its files in your project folder, out of git unless you choose to share the setup with your team: `velox.json` (the setup) and `.velox/`
(one folder per task with the ticket, study, decisions, plan, log and report, plus the project's notes).

Velox was called Flux before version 0.15.0. A project set up under the old name is moved to the new names
the first time a Velox command runs there.

## Contributing

Ideas and bug reports are welcome as issues. How Velox is built, its principles, feature list and every
design decision are in [docs/development.md](docs/development.md).

## Licence

[MIT](LICENSE)
