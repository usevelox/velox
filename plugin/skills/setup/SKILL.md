---
name: setup
description: Set up Velox for the current project folder. Learns the project on its own (repos, build/test/lint/run verbs, base branch, commit and branch conventions, accounts, secret paths), asks only what it cannot find out, then writes velox.json. User-invoked only.
disable-model-invocation: true
argument-hint: "[project folder, default: current directory]"
---

# /velox:setup — configure Velox for a project

You are configuring Velox for one project folder. A project folder may contain one git repo or
several side by side. Nothing from any company, stack or ticket system is assumed.

The developer should answer as few questions as possible and understand every one. **Learn
everything you can first, decide safe defaults yourself, ask only the gaps**, then show what you
decided on one screen. There is no target number of questions: a well-kept repo may need one,
an unusual one more. Every question follows `${CLAUDE_PLUGIN_ROOT}/docs/questions.md`.

## Hard rules
- **Never read, print or store a secret value.** Config stores only *where* a secret lives:
  an environment variable name, a file path, or a keychain item name.
- Do not change git state, do not create branches, do not commit. The one exception is the local
  exclude file in step 6, which is never committed.
- Never ask the developer to install, add or configure a tool, and never show them a command to
  run for that. Velox carries what it needs (its browser is built in). If something Velox cannot
  provide is missing (for example no git host login), say in one plain line what is missing and
  what it stops; do not stop the rest of the setup for it.
- Do not mention Velox's internal parts (scripts, hooks, config keys, tool names) in questions or in
  the summary. Speak about what the developer sees: branches, commits, pull requests, tickets.

## 1. Start
Resolve the project folder: the argument, else the current working directory. First run
`node "${CLAUDE_PLUGIN_ROOT}/scripts/migrate.js" "<project folder>"`: a project set up when Velox was
called Flux is moved to the new names; if it prints a line, show it to the developer as is. If a `velox.json`
already exists there, show the summary of step 5 built from it and ask: "Keep it (Recommended)" /
"Change something" / "Start over". A partial or invalid file counts as "Start over" recommended.
If it was written by an older Velox and lacks settings this version learns (for example how to
start the app, `app.services`), learn just those (step 2), show them, and ask "Add these
(Recommended)" / "Not now" before the summary.

## 2. Learn (no questions)
Run, and read the JSON of each:
- `node "${CLAUDE_PLUGIN_ROOT}/scripts/detect.js" "<project folder>"`: repos, stack and verbs per
  repo, long-lived branches, `baseGuess` with `baseConfident` and `baseEvidence`, `commitFormat`
  (format, confidence, examples) and `branchPattern` learned from the team's history,
  `aiAttributionSeen`, `prTemplate`, protected-branch guess, secret-looking paths.
- `node "${CLAUDE_PLUGIN_ROOT}/scripts/accounts.js" --repo "<repo path>" [...]`, one path per repo
  found (there is no `velox.json` yet; with one, pass the project folder instead): which logged-in git host
  account can push each repo (see `${CLAUDE_PLUGIN_ROOT}/docs/accounts.md`).
- Ticket hints: whether `.velox/portal.md` exists (a portal recipe from earlier), and, for a GitHub
  repo whose account can push, whether the developer has open issues assigned to them
  (`gh issue list --assignee @me --state open --limit 5`, run as that account per accounts.md).
- **The repo's own guide wins over guesses.** Read each repo's `CLAUDE.md`, `AGENTS.md`,
  `README` and `CONTRIBUTING` for the commands the team documents (build, format or lint, test
  scripts, how to run locally). When the guide names a test script (for example
  `scripts/run-tests.sh`) or a different build target, use it instead of the detected verb.
  If a verb is still missing, look at package scripts, Makefile and CI workflows.
- **How to start the app on this machine** (`app.services`), from the same guides, compose files,
  launch settings and package scripts: each piece that must run (a database in a container, the
  API, the web apps), its start command, the local address that answers once it is up (`ready`:
  `http://localhost:<port>` or `tcp://localhost:<port>` for a database), and what it needs
  (`needs`: the web app needs the API, the API needs the database). A start command that returns at
  once (such as `docker compose ... up -d`) also gets the matching `stop` command. Note any one-time
  preparation the guide mentions (for example a docker network) in the summary, and local files
  the app needs that are not in git (a local settings file): say whether they exist, never open
  them.
- The app, if the project has one people use in a browser: which repo serves the pages, and its
  local address (the port in the dev script, launch settings, a README line, an example env
  file). Whether it has a sign-in page (a login route or screen in the code).
- Test accounts for that app, following `${CLAUDE_PLUGIN_ROOT}/docs/test-accounts.md`: look only
  in the project's own seed, fixture, example and end-to-end test files for users with
  passwords, and note each file and the role of each user (admin, agent, customer...). Never
  open secrets files for this, and never print, copy or remember a password value.

## 3. Decide (no questions)
Fill everything below yourself; it goes on the summary screen, not into questions.

| Setting | Decide from |
|---|---|
| Project name | the folder name |
| Repos and verbs | detection; a verb the repo does not have is `null` |
| Git mode | `pr` when a repo has a git host remote an account can push; else `local-only` |
| Base branch | `baseGuess` when `baseConfident` is true |
| Protected branches | the long-lived branches found, plus `main` and `master` |
| Branch pattern | `branchPattern.pattern` when found; else `feat/{id}-{slug}` |
| Commit format | `commitFormat.format` when its confidence is at least 0.6; else `{type}({scope}): {desc}` |
| AI attribution lines | off (Velox's work looks like the developer's). If `aiAttributionSeen`, say so on the summary: the team's history has them, and the developer can turn them on |
| Every commit needs approval | yes (auto and hybrid tasks skip it, see `${CLAUDE_PLUGIN_ROOT}/docs/modes.md`) |
| Pull requests open as | drafts; auto-mode tasks open them ready for review |
| Account per repo | the only account that can push it |
| Commit identity | the repo's own identity; else the active one |
| Secret paths | the defaults plus every secret-looking path found |
| Secret references | none now; a task adds one when it needs it |
| Default mode | `ask` (Velox asks per task: hands-on, hybrid or auto) |
| Sensitive paths for auto mode | the defaults |
| Notifications on this machine | on |
| New-ticket checks | manual; the summary says the developer can turn on regular checks later with `/velox:detect` |
| Features folder for reports | `features` |
| velox.json | personal: kept out of git |
| Write-back for GitHub issues | `link` ("Closes #n" in the pull request, nothing else) |
| App address | the local address found; none if the project has no browser app |
| Services Velox may start | the start commands, addresses and order learned above |

## 4. Ask only the gaps
Ask, in as few prompts as possible (related questions together, up to four per prompt), only the
items below that step 2 and 3 could not settle. Each question says why it is asked; each choice
says in plain words what happens; every question ends with "I don't get this question, explain
it" (`${CLAUDE_PLUGIN_ROOT}/docs/questions.md`).

- **Where tickets come from**: always asked, because only the developer knows. Recommend what the
  hints point to: GitHub issues if they have issues assigned there; a web portal if a recipe
  exists. Choices: "GitHub issues", "A web portal in the browser", "I paste them myself".
  Example wording: "Where do your tasks arrive? Velox reads new tickets from there and moves them
  along as you work."
  - Web portal: also ask **what Velox may change there**, because it is visible to the team:
    "Nothing, I update it myself", "Move the status (e.g. to In Progress, then Under Review)",
    "Move the status and add a short comment with the pull request link". Recommend the first
    for a first project; say that nothing posted ever mentions Velox.
  - GitHub issues: ask nothing more unless the issues live in a different repo than the code
    (then ask which).
- **Base branch**: only when `baseConfident` is false. Name the candidates and the evidence
  ("develop received 12 feature merges, main none"), recommend the strongest.
- **Account**: only when several accounts can push a repo, or none can (accounts.md).
- **Commit identity**: only when accounts.md says to ask.
- **Verbs**: only when a repo has no build and no test command and none was found in its files:
  ask for the test command (recommend "None").
- **Test accounts**: only when the app has a sign-in page. Say why: "Velox can sign in to your app
  on this machine to try each change in the browser, the way you would." When accounts were
  found, name the roles and the file, never the passwords; choices: "Yes, on my local app
  (Recommended)", "Yes, also on a test server" (then ask its address; only a name with staging,
  stg, dev, test, qa or similar in it is accepted), "No, don't sign in". When none were found:
  "Is there a seed, fixture or example file with test users?" with "No, skip this
  (Recommended)" and the developer may type a path. Say plainly that Velox never signs in to a
  live site, and that a login in a secrets file (such as a `.secrets` folder) is used only on a
  local or test server, after asking each time, without Claude seeing the password.

If the developer picks "I don't get this question, explain it" or answers with a question,
explain what is being decided and what each choice means, with an example from this project,
then ask the same question again.

## 5. Summary (one screen)
Show a short plain list, grouped as: project and repos (with each repo's account), how work is
saved (base branch, branch name example built from the pattern, commit message example built
from the format, approvals, pull requests), tickets (source and what Velox may change), safety
(secret paths, protected branches), trying changes in the browser (the app's address and which
test accounts, by role; which services Velox starts, in what order, and that it stops only what it
started), and the defaults (mode, notifications, checks). Mark learned
values with "learned from your history". Then ask: "Looks good (Recommended)" /
"Change something" / "Explain something". For "Change something", ask what to change (they type
it), apply it, and show the summary again.

## 6. Write
1. Write `velox.json` in the project folder with this shape (defaults fill anything left out):
   ```json
   {
     "version": 1,
     "project": { "name": "..." },
     "repos": [ { "name": "...", "path": "...", "account": "<git host login, if bound>", "verbs": { "build": "...", "test": "...", "lint": "...", "run": "..." } } ],
     "git": { "mode": "pr", "base": "...", "protected": ["main", "master", "..."], "branchPattern": "feat/{id}-{slug}",
              "commit": { "format": "{type}({scope}): {desc}", "aiAttribution": false, "needsApproval": true },
              "pr": { "draft": true } },
     "secrets": { "paths": ["**/.env", "**/.env.*", ".secrets/**"], "refs": {} },
     "tickets": { "source": "github", "repo": "owner/name", "filter": { "assignee": "@me", "labels": [] }, "writeBack": "link" },
     "detection": { "options": ["manual"] },
     "report": { "featuresDir": "features", "diagrams": true },
     "modes": { "default": "ask", "autoPrDraft": false },
     "notify": { "machine": true },
     "app": { "repo": "<repo serving the pages>", "url": "http://localhost:3000", "testHosts": [],
              "accounts": [ { "role": "admin", "from": "db/seed.sql", "note": "the admin user in the seed" } ],
              "services": [
                { "name": "db", "repo": "api", "start": "docker compose -f compose.db.yml up -d", "stop": "docker compose -f compose.db.yml stop", "ready": "tcp://localhost:5432" },
                { "name": "api", "repo": "api", "start": "dotnet run --project src/Api", "ready": "http://localhost:5000", "needs": ["db"], "wait": 240 },
                { "name": "web", "repo": "web", "start": "pnpm dev", "ready": "http://localhost:3000", "needs": ["api"] } ] }
   }
   ```
   Ticket source values: `github`, `browser` (web portal), `manual`. Write-back values: `none`,
   `link`, `status`; for a portal, "move the status" is `link` and "status and comment" is `status`.
2. Keep Velox's working files out of git: for each repo, and the project folder if it is a repo,
   add `.velox/` to `<repo>/.git/info/exclude` if absent (local, never committed). Add the
   features folder and `velox.json` there too when they sit inside a repo, unless the developer
   chose to share them. For a web portal, also add `.playwright-mcp/` (the browser's scratch
   folder).
3. Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/check-config.js" "<project folder>"` and fix anything
   it reports without asking, unless the fix needs a decision.

## 7. Finish
Tell the developer in at most four lines: Velox is ready; what is now guarded (protected branches
cannot be pushed to, secret paths cannot be committed, each commit asks first if chosen); and the
next step:
- Web portal with no recipe yet: go straight on to the *teach* step of
  `${CLAUDE_PLUGIN_ROOT}/skills/portal/SKILL.md` (Velox opens its own browser; the developer only
  signs in).
- Otherwise: "Run /velox:work to pick your next ticket."
