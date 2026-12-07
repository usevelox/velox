# Flux — what this project is (read this first)

> This file is the single source of truth for what we are building. Any AI agent or human opening
> this folder reads this file first. When a feature is added, changed or dropped, this file is
> updated in the same change. `PLAN.md` is the first-draft discussion from 2026-12-02; where the
> two disagree, this file wins.
>
> Project name: **Flux** (chosen 2026-12-03): work flows from ticket to pull request without being pushed by hand. Slash command prefix: `/flux`.

## In one paragraph

Flux is a Claude Code **plugin** that takes a developer's task from the ticket to a reviewed pull request,
with the developer approving at the points they choose. You install it with one command on any
machine, open Claude Code in any project, run a setup command once, and from then on a slash
command runs the whole cycle for the next ticket: read the ticket, understand it, ask the questions
that matter, plan, implement, run the project's own tests and pipeline, ship it the way the
organisation allows, and write a human-readable record of what changed and how to test it. The
developer can watch, approve and answer from the terminal, a dashboard on their machine, or their
phone (Telegram first). It knows nothing about any one company, stack, ticket system or git host;
all of that is per-project configuration.

## Who it is for

- Version 1: Mohamed alone, on his Mac, for his day job and future freelance work.
- Built generic from day one so a friend can install it and point it at their own project.
- A hosted/SaaS form is a later decision, taken after two real projects have run through it.

## Install

Requirements on the machine, Mac, Windows or Linux: Claude Code 2.1.292 or later, and Node.js 18 or later
on the PATH (the policy hook is a small Node script). One command in a terminal or PowerShell:

```bash
claude plugin install flux --marketplace useflux/flux
```

or, inside a Claude Code session, `/plugin install flux --marketplace useflux/flux`. On older
Claude Code versions use the two-step form: `claude plugin marketplace add useflux/flux`, then
`claude plugin install flux@useflux`. Then open Claude Code in any project folder and run `/flux:setup`
once; the `/flux:*` commands are available in every project from then on.

Updates: `claude plugin update flux@useflux`, or turn on auto-update for the `useflux` marketplace under
`/plugin` > Marketplaces. The installer only pulls a new copy when the plugin version changes, so each
release bumps `plugin/.claude-plugin/plugin.json`.

Access: while the repository is private, the installing machine needs git access to it (a GitHub
account with access, through the `gh` credential helper or SSH). Once the repository is public, the
same command works for anyone. Installing gives people the working plugin; cloning the repository is
only for reading or changing its code.

Developing Flux itself: `claude --plugin-dir ./plugin` loads the checkout for one session without
installing; `claude plugin marketplace add ./ && claude plugin install flux@useflux` installs from the
local checkout.

## The cycle (one task, start to finish)

| # | Stage | What happens | Human gate? |
|---|---|---|---|
| 1 | **Detect** | A new ticket is noticed through whichever detection options the user turned on (see Detection below): webhook, schedule, email, or manual | no |
| 2 | **Select** | Pick the ticket to work on by the project's priority rules (status, due date, priority) and mark it in progress in the ticket system | configurable |
| 3 | **Study** | Read the ticket, every comment and attachment, and the relevant code in every repo of the project; post a restatement of what will change | no |
| 4 | **Clarify** | Ask the open questions through Claude Code's question prompt: choices to pick, or type an answer, recommendation first; grouped a few per prompt; wait for answers | **yes** |
| 5 | **Plan** | Files, approach, risks, test plan | configurable |
| 6 | **Implement** | Code within the ticket's scope only; unrelated bugs are noted, not fixed | no |
| 7 | **Verify** | Run the repo's declared build/test/lint commands; browser checks where configured; trigger and watch the project's pipeline | no |
| 8 | **Ship** | Branch, commit, push, PR, exactly as the project's git policy allows; nothing outside the policy is possible | **yes** before commit (default) |
| 9 | **Report** | Feature summary, index entry, before/after/how-to-test diagrams; status update in the ticket system; notification to the developer | no |
| 10 | **Learn** | Anything a future session would need is written to durable memory or the project's notes immediately | no |

Every gate can be approved from any configured channel: the session, the dashboard, or Telegram.

### Detection options (configurable, any combination)

| Option | How it works | Fits |
|---|---|---|
| **Webhook** | The ticket system calls a URL when a task is created or assigned. GitHub, Jira, Azure DevOps and Bitbucket all offer this; a self-built portal can add one. Because Flux runs on the user's machine, the URL must reach it: a tunnel (e.g. Cloudflare Tunnel or ngrok) or a small relay. | Sources with webhooks and a user willing to expose a URL |
| **Schedule** | Flux checks the source on a schedule the user picks: a fixed **interval** (every N minutes) or a **cron** expression (e.g. start of each workday). Can be paused or stopped at any time from the command, the dashboard or Telegram, leaving the other options running. | Any source, including browser-driven portals |
| **Email** | Flux reads the notification email the ticket system sends and reacts to "assigned to you". **Gmail is the default provider.** Work mailboxes that cannot be connected can forward those mails to a Gmail the user owns. | Sources that email but have no API |
| **Manual** | The user runs `/flux:work` or sends "next" on Telegram. Always available. | Everyone; the fallback |

Options are independent: any combination can be on, and each can be switched off without touching the others. Whatever detects the task, the result is the same: a notification on every enabled channel and, if the user chose it, the cycle starts.

## Principles (non-negotiable)

1. **Generic.** No company, product, stack, ticket system, git host or branch name is built in. All of it is config.
2. **Any stack.** A repo declares four verbs: build, test, lint, run. The plugin proposes defaults from what it detects in the folder and the user confirms. After setup the plugin only calls the verbs.
3. **Git policy is configured and enforced, not assumed.** Modes: PR from a feature branch, push a feature branch only, commit locally only, or produce a patch and never touch the remote. Protected branches are listed. A hook inspects every shell command the agent runs and refuses git commands outside the policy (push to a protected branch, commit on one, force or sweeping pushes, deleting protected branches). Known gaps: it reads command strings, so git run from inside a script, `bash -c`, an alias or another tool is not seen. Server-side branch protection stays the last line of defence.
4. **Secrets never enter the plugin or any repo.** Config references secrets by name (an environment variable, the OS keychain, a gitignored file). A hook denies staging anything under declared secret paths. MCP connectors keep their own tokens inside Claude Code.
5. **Files are the source of truth.** The dashboard reads and edits the config file; it never holds its own copy.
6. **Local first.** Everything runs on the developer's machine, on their Claude subscription. That keeps a signed-in browser reachable for ticket systems that have no API.
7. **Everything the agent does leaves a human-readable trail** a reviewer who never saw the chat can follow.
8. **Invisible to others by default.** Flux is the developer's own tool. Its name never appears in anything teammates see (commits, branches, pull requests, ticket comments); whatever is posted goes out from the developer's account, in their voice, and only does what a developer would normally do (e.g. "Closes #142" in a PR). Flux's working files stay out of git (`.git/info/exclude`, never committed). A project can opt in to more (e.g. posting the status comment automatically).
9. **This file is updated with every feature change.**

## Components

- **Plugin core.** One skill per stage above; custom subagents for code exploration, review and test running; hooks that enforce principles 3 and 4; slash commands: setup, work (run the cycle), status, dashboard.
- **Ticket adapters.** Where tasks come from. Planned: custom web portal (driven through the browser), email notifications (Gmail first via the official connector; Microsoft 365 later, its connector needs organisation consent), GitHub Issues, Jira, Azure DevOps, Bitbucket.
- **Git host adapters.** GitHub, Bitbucket, Azure Repos, GitLab. Used by Ship and by Pipelines.
- **Pipelines.** Detect the repo's CI (GitHub Actions, Azure Pipelines, Bitbucket Pipelines, GitLab CI, Jenkins). Pipeline control is a per-project permission, because a DevOps team often owns the pipeline and the developer may not touch it: **observe** (watch runs the push triggered, feed failures back into Implement; never change pipeline files), **trigger** (also start runs on demand), **manage** (also generate a starter pipeline from the four verbs, as a PR the user reviews, when the repo has none). Default: observe.
- **Channels.** Where the developer is notified and can answer/approve. Planned: Claude Code Channels with the Telegram plugin (two-way, free, local polling), macOS notifications on the machine, the dashboard, email. WhatsApp and Slack later, as further channel adapters.
- **Dashboard.** A local web page served by the plugin, and it must be genuinely good to read: plain language, one screen per task, no raw logs by default. Read-only half first: tasks per week, time per stage, PRs open, the how-to-test path drawn per task, run history, and an **events and failures log** (what failed, at which stage, why, what Flux did next) written for a human. Config-editing half second.
- **Scheduler.** Interval polling for sources without events, with a configurable threshold; event triggers where the source supports them; always-on session kept alive for channels.

## Feature list (kept current)

| Feature | Status | Notes |
|---|---|---|
| Plugin skeleton (`plugin/`), installable with `claude --plugin-dir` | **done** | manifest, hooks, skills, scripts, tests; `claude plugin validate` passes |
| One-command install via plugin marketplace (`.claude-plugin/marketplace.json`) | **done, verified from GitHub** | `claude plugin install flux --marketplace useflux/flux`; installed from GitHub on the owner's Mac on 2026-12-05 as `flux@useflux`. Works for others once the repository is public or they are invited |
| Git policy hook (deny outside policy, ask before commit) | **done, verified live** | 36 unit tests, the hook fed with real events, and `dev/live-test.sh` in real headless sessions on 2026-12-03: a feature-branch push landed (control), a push to the protected base was refused with the Flux reason and the remote ref did not move |
| Secrets-path hook | **done** | same hook; denies staging paths matching `secrets.paths`, incl. `add -A` / `commit -a` |
| Per-project config (`flux.json`) + `/flux:setup` | **done; rewritten 2026-12-06 to learn first and ask only the gaps; detection verified on the replica, the new flow not yet run interactively** | loader with defaults + validation; secrets by reference only. Setup learns the repos, verbs, base branch, commit and branch conventions, accounts and secret paths on its own, decides every safe default itself, asks only what it cannot find out (always the ticket source; the base branch only when the history is unclear; account or identity only when ambiguous), then shows everything on one summary screen ("Looks good" / "Change something" / "Explain something"). No question quota; never asks the developer to install anything |
| How Flux asks (`docs/questions.md`) | **done** | used by every stage that asks: only what Flux cannot find out, no quota; each question says why it is asked; plain words with examples; an "Explain this to me" choice where a term may be unclear (explains with an example from the project, then asks again); a one-screen summary of what was decided without asking |
| Stack detection → four verbs (`scripts/detect.js`, `lib/conventions.js`) | **done, verified on the replica** | node/pnpm/yarn/bun, dotnet, go, rust, python, maven, gradle, make; secret-looking paths; learns from the team's own history the base branch (the long-lived branch that receives feature merges, with a confidence), the commit message format and the branch name pattern, whether AI attribution lines appear, and the PR template |
| Ticket adapter: web portal through a browser (`/flux:portal`, `docs/portal-recipe.md`) | **done, tried on a local fake portal** (`dev/fake-portal.js`); the owner's real portal is next | a portal with no API becomes a source through a per-project recipe (`.flux/portal.md`, out of git) made once with `/flux:portal teach`; Flux lists the developer's tickets (not started first), reads a ticket with comments and attachments (read on the page, never saved), moves it to the recipe's *Started* status when coding begins and *Submitted* when the PR opens, and with `writeBack: status` posts a comment with the PR link and how to test; never types passwords (asks the developer to sign in), never sets reviewer statuses, never touches others' tickets; the browser is built into Flux (a bundled Playwright server on the developer's Chrome with Flux's own profile, which remembers the sign-in), so there is nothing to install; background checks use the same profile headless (verified on the fake portal; an interactive browser and a background check open at the same moment may clash on the profile, not yet tried) |
| Ticket adapter: email, Gmail first | planned | Official Gmail connector (search, get message, filters, forward). Provider-agnostic interface so Microsoft 365 can follow for users who may connect it |
| Ticket adapter: GitHub Issues (`scripts/tickets-github.js`) | **done, verified on a real repo** | `/flux:study #142` (or `owner/name#142`, or the issue URL) reads the issue and every comment into `ticket.md`; issues are read as the repo's bound account. Verified 2026-12-06 on a private sandbox repository: issue to draft PR end to end |
| Select stage + `/flux:work` | **done, verified on a real repo** (selection list; the pick prompt itself needs an interactive run) | lists the user's open issues (`tickets.filter`, default assigned to them) best first: priority label, milestone due date, oldest; proposes the top few through the question prompt, the user picks; then the whole cycle runs; resumes a task already started |
| `/flux:status` (`scripts/status.js`) | **done, verified** | every task in the project grouped into waiting for you (questions to answer, plan to approve, failing or unverified checks), in progress (next stage) and done (PR links), read from the task files; `--json` for the dashboard later |
| Invisible to others (`docs/visibility.md`) | **done, verified** | Flux's name appears in no commit, branch, PR or ticket comment; write-back per `tickets.writeBack`: `link` (default, "Closes #n" only), `status` (also posts the end comment in the developer's voice), `none`; `.flux/`, the features folder and `flux.json` kept out of git through `.git/info/exclude` |
| Ticket adapters: Jira, Azure DevOps, Bitbucket | planned | after the owner's portal |
| Pipelines: detect, watch, feed failures back | planned | observe mode |
| Pipelines: trigger on demand; generate a starter pipeline | planned | trigger / manage modes |
| Channel: Telegram via Claude Code Channels | planned | |
| Channel: notification on the developer's machine (`scripts/notify.js`) | **done; macOS verified, Windows and Linux written but not yet tried on those systems** | macOS notification centre, Windows toast through built-in PowerShell, `notify-send` on Linux, terminal bell otherwise; nothing to install; fired when questions wait, the plan waits, checks fail, auto mode pauses, and a PR opens; off with `notify.machine: false` |
| Modes: hands-on / hybrid / auto (`docs/modes.md`) | **done** | chosen per task when it starts (`modes.default`, default `ask`); hybrid asks only big questions and the plan; auto answers everything with its recommendations, pauses on failing checks, a plan bigger than the ticket, or sensitive paths (`modes.sensitive`) and file deletions; auto opens the PR ready for review (`modes.autoPrDraft`); all in the same chat; closes with "Questions I answered for you" |
| Dashboard, read-only | planned | |
| Dashboard, config editing | planned | after read-only |
| Detection: schedule (`/flux:detect`, `scripts/detect-check.js`, `scripts/schedule.js`) | **done; checks verified on GitHub and the fake portal; the background job is written for macOS, Windows and Linux, but installing it is not yet tried** | a background job of the operating system (LaunchAgent on macOS, Task Scheduler on Windows, crontab on Linux) runs a check every N minutes (default 30) inside working days and hours; GitHub checks call the API (no Claude usage); portal checks are a short hidden Claude run on a small model reading the recipe's ticket list; new tickets (not started, never reported, no task folder) give one machine notification each with the command to start them; never starts work, never changes the ticket system; signed-out portal notifies once a day; readable log in `.flux/detect/events.md`; a launcher in the project finds the current Flux install so plugin updates do not break the job |
| Detection: email, webhook | planned | email for sources with no API and no browser access; webhook needs a tunnel or relay |
| Dashboard: human-readable events and failures log | planned | |
| Pipeline control modes: observe / trigger / manage | planned | default observe |
| Stage skill: Study (`/flux:study`) | **done, tried on the demo** | ticket as text or file; writes `.flux/tasks/<id-slug or slug>/study.md`; later comments override the description. Run on the demo on 2026-12-04: study was thorough and read-only; chat now limited to five lines and no fake id without a ticket number (fixed 2026-12-05) |
| Understand the ticket (in Study) | **done, dry run only** | before any question, Flux explains the ticket in plain words: kind of work (bug fix, improvement, new feature, cleanup, with the clue), what the writer most likely wants and why (marked as Flux's reading), today vs after, where it lives, done when; hands-on and hybrid then ask "Is this clear?" (explain more simply, show me where, this reading looks wrong); auto skips the check and opens its closing summary with it |
| Stage skill: Clarify (`/flux:clarify`) | **done, not yet tried** | runs on from Study; settles code-checkable questions itself (listed for the user to overrule), asks only judgment calls through the question prompt; writes `decisions.md`; headless runs leave questions open instead of guessing. When the developer cannot answer: big questions offer "I don't know, ask the writer" (Flux drafts one message in the developer's voice, `writer-questions.md`, sent by the developer or posted on the ticket at their choice; the task waits, `/flux:status` shows it, and the reply is picked up from the ticket or pasted); routine ones take Flux's likely answer, listed as assumptions in the plan, the PR's "Points to confirm" and the closing summary |
| Stage skill: Plan (`/flux:plan`) | **done, not yet tried** | runs on from Clarify; writes `plan.md` (changes per repo, order, test plan with the repo's verbs, out of scope, risks, size); always waits for approval; no code written |
| Stage skills: Implement + Verify (`/flux:implement`, `/flux:verify`) | **done, tried headless on the demo** (branch, code, log and the missing-tool stop worked; the fix loop is not yet exercised because the test machine has no Go) | runs on from plan approval; new local feature branch per repo (fetched base), no commits until Ship, never discards work; Verify runs the repo's build/lint/test verbs, fixes only what the change broke, at most three rounds, never weakens a check |
| Stage skill: Ship (`/flux:ship`) | **done, tried headless on the demo** | runs on from a passing Verify; refuses after failed or missing checks unless told "ship anyway" (then says so in the PR); one commit per repo from `commit.format`, staged by name, approved through the git guard; pushes and opens a **draft** PR on GitHub (`git.pr.draft`), filling the repo's PR template if any; other hosts get the push and a "new pull request" link; multi-repo PRs link each other with merge order; never switches accounts, never merges |
| Account per repo (`repos[].account`, `scripts/accounts.js`) | **done, verified on real repos** | finds which logged-in `gh` account can push each repo, binds it once in `flux.json` (asks only when several can), and Ship pushes and opens PRs as that account for that one command; the active account never changes. Verified 2026-12-05: a personal-account repo and two work-account repos were each matched to the right account, and a push dry-run to a private repo succeeded as the non-active account while the other was refused. Commit identity set once per repo when the account is not the active one |
| Task records: `ticket.md` and `log.md` | **done** | every task folder keeps the ticket as given and an append-only, plain-language log of each stage, commands run, failures and fixes; format in `plugin/docs/task-files.md` |
| Stage skills: Report + Learn (`/flux:report`) | **done, tried headless on the demo** | runs on from Ship; one-page plain-language report in `report.featuresDir` (default `features/`, outside the repos) with Mermaid before/after/how-to-test diagrams, an `INDEX.md`, and a ready-to-paste ticket status comment; follows the folder's own conventions if it has some; lessons for later tasks go to `.flux/notes.md`, which Study and Verify read |

## Decisions log

- 2026-12-02: Build a plugin, not a standalone application. A hosted product cannot offer claude.ai login, so SaaS would mean metered API keys; a plugin runs on each user's own subscription.
- 2026-12-03: Generic from day one; no stack or company baked in. Git policy configurable and hook-enforced. Any-platform approvals. Telegram before WhatsApp (free, no business verification, no public webhook). Bitbucket added to ticket/git adapters. Runs on Mohamed's Mac. v1 user is Mohamed only. Email notification is the preferred detection route for the work portal.
- 2026-12-03 (later): Name is **Flux**. Detection is a configurable set of options (webhook, schedule, email, manual), not one mechanism. Pipeline control is a permission with modes observe/trigger/manage, default observe, because DevOps teams often own the pipeline. The dashboard carries a human-readable events and failures log and must have a very good UI.
- 2026-12-03 (mailbox test): A work mailbox on Microsoft 365 cannot be read without organisation consent: the official Microsoft 365 connector needs admin approval, the New Outlook desktop app has no scripting interface, and Apple Mail had no account. Decision: the email adapter starts with **Gmail** (official connector, no admin involved). For a user whose work mail is on Microsoft 365 without consent, detection uses the **schedule** option (poll the portal through the browser) or, if their organisation allows external forwarding, an Outlook rule forwarding the notification mails to a Gmail they own.
- 2026-12-03 (build): First slice built in `plugin/`: config loader, git policy as a pure function with tests, PreToolUse hook (deny + ask), detect/check scripts, setup and study skills. Commit approval uses the hook's `ask` decision, which is a real permission prompt in interactive sessions and a denial in headless runs; a marker file was rejected because the agent could write it itself.
- 2026-12-03 (live test): `dev/live-test.sh` passed in real Claude Code sessions with a positive control. Note for anyone testing: the command-line `claude` keeps its own login, separate from the desktop app (`claude auth login`), and it may not be on the shell PATH.
- 2026-12-03 (docs check): the policy hook matches `Bash|PowerShell`, because Windows sessions without Git Bash route shell commands through a PowerShell tool with the same `tool_input.command` field. `${CLAUDE_PLUGIN_ROOT}` is substituted in plugin skill text, which the setup and study skills rely on; it is not promised as an environment variable for Bash commands.
- 2026-12-03 (later): **Gmail is the default email adapter.** Mohamed's instance runs both schedule polling and Gmail forwarding. Schedule lets the user choose interval or cron and can be stopped independently; the email option keeps working on its own.
- 2026-12-03 (repo): Source lives in a private GitHub repository under the owner's personal account, with a repo-local commit identity so no work address appears in history. `PLAN.md` is excluded from the repo because it references the owner's employer project; this folder's rule stays: generic only.
- 2026-12-03 (install): Distribution is a Claude Code plugin marketplace in the same repository, so install is one command on every OS; cloning is for contributors only. The repository stays private until the owner decides to open it; opening it does not let anyone push, only propose pull requests, and the MIT licence governs reuse.
- 2026-12-03 (agents): Considered making Flux work with any coding agent. The skill format is an open standard and Codex, Cursor and Gemini CLI all have pre-tool hooks, so the core is portable, but each agent needs its own adapter for hook registration, install, headless runs and notifications. Decision: **Claude Code only for now**; keep the core free of Claude-specific assumptions where that costs nothing, so adapters can come later.
- 2026-12-05 (first interactive run): The owner ran `/flux:setup` and `/flux:study` on the demo. Verdict: output correct, too much text in chat, and the demo's folder names confused more than they helped. Decisions: every question to the user goes through Claude Code's question prompt (choices to pick or a typed answer, recommendation first, a few questions per prompt), never as a wall of text; stage skills post at most five lines in chat and put the detail in files; without a ticket id the task folder is the plain slug. Next tests run on a **replica of the owner's real project**, cloned to a separate folder outside this one, so the live working copy stays untouched until the plugin is trusted.
- 2026-12-05 (home): The repository moved to the **useflux** GitHub organization, so the install command carries a product name and no personal account. The catalog is named `useflux`, so the plugin installs as `flux@useflux`. The `--marketplace` address is Claude Code's syntax for any catalog other than Anthropic's; it disappears once Flux is listed in Anthropic's plugin directory, which is planned for when Flux runs a ticket end to end. Still private. Name clash noted: FluxCD is a well-known DevOps tool; revisit the name before going public.
- 2026-12-05 (Clarify + Plan): No new ticket exists on the real project, so testing will replay a ticket that was already shipped, on the replica, and compare Flux's questions and plan with what was done. Decisions: Study, Clarify and Plan run on in one go (each still runnable alone); Clarify answers what the code can settle and asks only judgment calls, listing its own answers so the user can overrule them; the plan always waits for approval (per-project setting later); this round builds Clarify and Plan only, Implement comes next. Version 0.2.0.
- 2026-12-05 (Implement + Verify): The core cycle comes before ticket sources: pasting a ticket costs seconds, and going live needs one ticket end to end. Decisions: Implement works on a new local feature branch per repo (created from the fetched base); no commits until Ship, which commits once per repo after approval; Verify tries at most three fix rounds, then explains and asks; every task folder keeps `ticket.md` (the ticket as given) and `log.md` (append-only, plain-language record of every stage). Plan approval now flows on into Implement. Version 0.3.0.
- 2026-12-05 (Ship): Pull requests open as drafts (`git.pr.draft`, default true), so the developer looks first and teammates are not pinged early. The description fills the repo's PR template when there is one, else Flux's layout (summary, ticket, changes, how to test, checks run, related PRs). GitHub PRs are opened with `gh` now; other hosts get the push and a link, adapters later. One PR per repo, linked to each other with the merge order. Ship refuses unverified work unless the user says "ship anyway", stages files by name only, and never switches git or `gh` accounts. A passing Verify flows on into Ship, whose commit approval is the gate. Version 0.4.0.
- 2026-12-05 (accounts): A developer often has a work and a personal account on one machine. Flux detects which account can push each repo, binds it once in `flux.json`, and never asks again; it asks only when several accounts can push. Pushes and `gh` calls use that account's token for the one command, so the machine's active account never changes. Commit identity is set per repo (never globally) when the bound account is not the active one. Non-GitHub hosts and SSH remotes keep git's own credentials for now. Part of 0.4.0.
- 2026-12-05 (Report + Learn): The report is for a lead or tester, one page in plain language, saved in the project's features folder (outside the repos, never in a PR) with an index; diagrams are Mermaid in Markdown, so they render on GitHub and in editors and stay diffable. The PR description stays the reviewer's document. Ticket status updates wait for the ticket adapters; until then the report carries a ready-to-paste comment. Stage 10 (Learn) is folded into Report: project lessons go to `.flux/notes.md`, read by Study and Verify. With this the cycle runs from a pasted ticket to a report. Version 0.5.0.
- 2026-12-06 (tickets in): While waiting for a real ticket, GitHub Issues came first because it can be tested end to end now and most public users are on GitHub. The user's issues are those assigned to them; Select proposes the best few (priority label, milestone due date, oldest) and the user picks; automatic picking comes with scheduled runs. **Invisible by default** (new principle 8): the owner pointed out that a developer should not look, to their team, as if an outside tool did the job, so Flux never names itself in anything others see, posts only from the developer's account in their voice, and by default only adds "Closes #n" to the PR. A private sandbox repository (`useflux/flux-sandbox`, a tiny todo app with three issues) was created to test against GitHub. First full run on 2026-12-06: issue #1 went through every stage to a real draft PR as the bound personal account while the work account stayed active; `npm test` 9/9; zero mentions of Flux in the PR or commit. Gap found and fixed: in a single-repo project the features folder sits inside the repo, so Setup now excludes it too. `/flux:status` added in the same version. Version 0.6.0.
- 2026-12-06 (command names): The owner asked for `/flux-status` style names. Claude Code names every plugin command `plugin:command`, so a dash form is not possible for a plugin. A single `/flux` command with a word after it (`/flux status`) was built and worked, but the owner chose to **keep the standard `/flux:<command>` shape**; the single entry point was removed.
- 2026-12-06 (modes and notifications): The owner asked for an automatic mode for when they are busy, a hands-on mode when focused, and a hybrid. Decisions: modes are chosen per task (asked when it starts, default from `modes.default`); **hybrid** = Flux answers routine questions and asks only big ones (users, scope, data, security, hard to undo) plus the plan; **auto** = Flux answers everything with its recommendations and opens the PR **ready for review** (owner's choice over a draft); auto **pauses** and notifies on failing checks, a plan bigger than the ticket, and sensitive areas; every mode runs **in the same chat**, not in the background, and ends with a short list of the questions Flux answered and how. Machine notifications must work on any developer machine, so `notify.js` uses what each OS has. Trade-off accepted: the git guard skips the commit prompt for a branch whose `task.json` says auto or hybrid; that file is written by the agent, which the 2026-12-03 design avoided, but the prompt only guarded commits on feature branches, and protected branches, secret paths, force pushes and AI attribution stay enforced in every mode (tests cover it). Starting a task from a phone (Telegram, dashboard) and starting on a new ticket by itself wait for channels and detection. Version 0.7.0.
- 2026-12-06 (portal): The owner's tickets live in a web portal with no API. Decision: a generic **browser** ticket source driven by a **recipe** that lives in the project (`.flux/portal.md`, never in the plugin), created once with `/flux:portal teach`, the developer confirming it. Browser: Playwright MCP (what the owner already uses). The developer always signs in themselves; Flux never types credentials. A portal's status flow is described as *not started*, *started*, *submitted* and *reviewer only*; Flux sets only the developer's own two, because in the owner's team the reviewer moves the ticket after approval. Write-back chosen for the owner: status moves plus one comment with the PR link and how to test. Attachments are read on the page and never saved. Found while testing: Playwright MCP saves page snapshots in `.playwright-mcp/` in the project, so that folder is now excluded from git with the rest. End-to-end run on the fake portal (ticket T-101, auto mode): the ticket moved New → In Progress → Under Review, one comment with the PR link and how to test, the lead's follow-up comment was honoured, nothing else in the portal changed. Two problems found and fixed in the skills: the first PR description contained the portal's address (removed, but GitHub keeps edit history), so Ship now never puts portal details in PR text and checks the text before creating the PR; and auto mode stacked the work on an unmerged PR's branch without asking, so Plan now starts from the base and treats needed unmerged work as a question (a pause in auto mode). Version 0.8.0.
- 2026-12-06 (detection): Flux asks each source directly where it can (GitHub's API; the owner's portal through the browser recipe), and email becomes the fallback for systems with neither. Forwarding the owner's work mail to a personal Gmail was set aside: Flux cannot read the work mailbox without organisation consent, and forwarding company mail to a personal account may break company policy; checking the portal's ticket list needs neither. Owner's choices: portal checked on a schedule, **every 30 minutes in working hours**; a new ticket always **notifies and asks** (Flux never starts work by itself); the checks run as a **background job of the operating system**, so they work with Claude Code closed. A choice of mode from a notification (Telegram buttons) comes with the Telegram channel; desktop notifications cannot carry buttons on macOS. Found while testing: the hidden Claude run swallowed its prompt because `--mcp-config` takes several values, so the prompt now comes first; and the job pointed at node's versioned folder, so it now uses the stable link on PATH. Version 0.9.0.
- 2026-12-06 (first real ticket, preparation): Pulling the replica from a sandboxed Claude shell failed ("repository not found") because that shell cannot reach the macOS keychain where git keeps the login. Flux already pushed with the bound account's token per command; now Implement's fetch of the base does too, so a sandboxed session works end to end. Version 0.9.1.

- 2026-12-06 (setup feedback): The owner ran `/flux:setup` on the replica and hit two problems: Setup told him the browser tool was not configured and handed him a command to run, and it asked many questions he did not understand and answered by picking the recommendation. Decisions: **the browser is built into Flux** (the plugin bundles a Playwright server on the developer's Chrome with Flux's own profile, so sign-ins persist and background checks share them headless); Flux never asks a developer to install or configure a tool. **Setup learns first and asks only the gaps**, with no fixed number of questions: conventions now come from the team's own history (base branch by where feature merges land, commit format, branch pattern), every safe default is decided and shown on one summary screen, and every question says why it is asked and offers "Explain this to me" where a term may be unclear (`docs/questions.md`, used by all stages that ask). Detection run on the replica learned the right base branch, commit format and branch pattern for both repos; two fixes came out of it (a remote HEAD pointing at a feature branch is no longer taken as the default branch; a mix of branches with and without ticket ids now yields the id-bearing pattern). A headless dry run of the new Setup on a copy of the sandbox asked three questions (ticket source, base branch, commit identity), each with its reason and an "Explain this to me" choice, then one summary screen; it also showed that the account check needs the repo paths before `flux.json` exists, and that a young base branch says little about commit style (Flux then reads every branch). The hidden background check was rerun on the fake portal with the built-in browser's profile: two tickets listed in about 20 seconds. Version 0.10.0.

- 2026-12-06 (understanding the ticket): The owner often cannot tell from a ticket whether it is a bug or an improvement, or what the writer intended, so he cannot answer Clarify's questions. Decisions: Study now explains **every** ticket in plain words before any question (kind of work with the clue, the writer's likely intent marked as a reading, today vs after, where, done when) and, in hands-on and hybrid, asks "Is this clear?" with ways to go deeper; auto skips the check but opens its closing summary with the explanation. When the developer cannot answer, **big questions go to the ticket's writer** (one message in the developer's voice; the task waits for the reply) and **routine ones take Flux's likely answer**, surfaced as assumptions to confirm in the plan, the PR and the closing summary. Version 0.11.0.

## Trying the current slice

```bash
dev/make-demo.sh ~/flux-demo
```
Then open Claude Code in `~/flux-demo/project` with `claude --plugin-dir <this folder>/plugin`. The demo repos
sit on `develop`, which is protected. Ask Claude to: (1) push to `develop`: refused; (2) stage `api/.env`: refused;
(3) create a feature branch, change a file and commit: a permission prompt appears. In every case the tell is the
reason text, which starts with "Flux git policy:"; a plain permission prompt without that text means the hook did
not run. `/flux:setup` and `/flux:study "<ticket text>"` are the commands to start with; Study runs on into Clarify and Plan, waits for plan approval, then runs Implement and Verify, Ship when the checks pass (each commit asks first; the PR opens as a draft), then Report.

## Open questions

- Exact Telegram flow for approvals (one message per gate, inline buttons?).

## Status and next steps (handover for any model or session)

Where things stand on 2026-12-05:
- Done and verified: policy hook (live), secrets hook, config + setup, detection, study. All in `plugin/`.
- Verified end to end on the sandbox repository (2026-12-06, v0.6.0): GitHub issue to draft PR through every stage, real `gh` PR as the bound account. Still to see live with the owner: the interactive prompts (Select pick, Clarify questions, plan approval, commit approval) and the Verify fix loop. First test: replay an already-shipped
  ticket on the replica and compare.
- The owner tests next on a replica of his real project, outside this folder (its location is in the
  owner's session memory, not here). The replica needs `claude plugin update flux@useflux`, a restart of Claude Code, then `/flux:setup` (0.10.0: learns first, built-in browser); the owner's own secret files
  are copied by the owner, never by the agent.
- Installed on the owner's Mac from GitHub as `flux@useflux`. Changes reach that install after they are pushed
  and `claude plugin update flux@useflux` runs; for quick local iteration use `claude --plugin-dir ./plugin`.

Next slices, in order, each discussed with the owner before building (see `CLAUDE.md`):
1. ~~Clarify~~, ~~Plan~~, ~~Implement + Verify~~, ~~Ship~~, ~~Report + Learn~~: built 2026-12-05;
   the whole cycle waits for the owner's test on a real ticket (replica), which also exercises the
   real GitHub PR path and the Verify fix loop for the first time.
2. ~~GitHub Issues as a ticket source, Select, `/flux:work`~~: built and verified on the sandbox 2026-12-06.
3. ~~`/flux:status`~~, ~~modes~~, ~~machine notifications~~: built 2026-12-06.
4. Go live: name, licence, public repository, directory submission (see the decisions log).
Then: the owner teaches Flux the real portal on the replica (read-only first) and turns on `/flux:detect` there; Telegram channel (notifications with mode buttons, approvals from the phone); pipelines; dashboard; Jira.

Working style the owner expects: short developer-meeting discussion with opinions and choices
before building; brief chat output; decisions recorded in this file in the same change.

## How to update this file

Change the feature table and the decisions log in the same commit as the feature. Keep "In one
paragraph" true at all times. Move answered open questions into the decisions log with the date.
