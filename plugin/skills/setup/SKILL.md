---
name: setup
description: Set up Flux for the current project folder. Creates flux.json (repos, build/test/lint/run verbs, git policy, secret references, ticket source, detection options). User-invoked only.
disable-model-invocation: true
argument-hint: "[project folder, default: current directory]"
---

# /flux:setup — configure Flux for a project

You are configuring Flux for one project folder. A project folder may contain one git repo or
several side by side. Nothing from any company, stack or ticket system is assumed: everything
below is asked or detected, then confirmed by the user.

## Hard rules
- **Never read, print or store a secret value.** Config stores only *where* a secret lives:
  an environment variable name, a file path, or a keychain item name.
- Do not change git state, do not create branches, do not commit. The one exception is adding
  `.flux/` to `.git/info/exclude` (step 5), a local file that is never committed.
- Ask with Claude Code's question prompt (the `AskUserQuestion` tool): each question offers
  choices the user can pick, or they type their own answer. Put your recommendation first and
  label it "(Recommended)". Group related questions, at most four per prompt. Never ask as a
  wall of text in chat.

## Steps
1. Resolve the project folder: the argument, else the current working directory. If a
   `flux.json` already exists there, say so, show the summary from step 6 and ask whether to
   edit it or stop.
2. Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/detect.js" "<project folder>"` and read the JSON:
   repos found, stack and proposed verbs per repo, git remote and branches, base-branch guess,
   secret-looking paths seen.
3. Confirm with the user through the question prompt, grouped into a few prompts (project and
   repos; git policy; commit rules; secrets; tickets and detection), each question with choices
   and your recommendation first:
   - Project name.
   - Repos to include and, for each, the four verbs (build, test, lint, run). Show the detected
     commands; the user corrects any. A verb may be `null` if the repo has none.
   - Git policy: mode (`pr` = feature branch + pull request, `branch-only` = push feature branch,
     no PR, `local-only` = commit locally, never push, `patch` = produce a patch file, never
     touch the remote), base branch, protected branches, branch name pattern.
   - Commit: message format, whether AI attribution lines are allowed, whether every commit
     needs the user's approval (recommend yes), and whether pull requests open as drafts
     (recommend yes).
   - Secret paths (globs the agent must never stage) and secret references the project will
     need (name + where it lives). Explain that values are never written here.
   - Ticket source: `manual` (the user pastes the ticket), `github` (GitHub Issues), or `browser`
     (a web portal with no API; after writing `flux.json`, run the *teach* step of
     `${CLAUDE_PLUGIN_ROOT}/skills/portal/SKILL.md` to make its recipe together). For
     `github`: the repo holding the issues (default: the first repo's GitHub origin), which issues
     are the user's (default: assigned to them, optional labels), and write-back (`link`
     recommended: "Closes #n" in the PR only; `status` also posts the end-of-task comment; `none`).
     Explain that nothing posted ever mentions Flux.
   - Default mode for new tasks (`ask` recommended: Flux asks per task; or always `hands-on`,
     `hybrid` or `auto`; see `${CLAUDE_PLUGIN_ROOT}/docs/modes.md`), whether auto mode opens PRs
     ready for review (default) or as drafts, the sensitive paths that make auto mode pause
     (show the defaults), and whether to show notifications on this machine (default yes).
   - Detection: `manual` only, or also `schedule` (Flux checks the ticket source every N minutes
     during working hours and notifies the user of new tickets; it never starts work by itself).
     If the user wants `schedule`, after writing `flux.json` run the *on* step of
     `${CLAUDE_PLUGIN_ROOT}/skills/detect/SKILL.md`, which asks before installing anything.
   - Accounts: for repos on GitHub, follow `${CLAUDE_PLUGIN_ROOT}/docs/accounts.md` to find which
     logged-in account pushes each repo. Bind it without asking when only one can; ask once when
     several can. Settle the commit identity there too.
4. Write `flux.json` in the project folder with this shape (omit nothing the user answered;
   defaults fill the rest):
   ```json
   {
     "version": 1,
     "project": { "name": "..." },
     "repos": [ { "name": "...", "path": "...", "account": "<git host login, if bound>", "verbs": { "build": "...", "test": "...", "lint": "...", "run": "..." } } ],
     "git": { "mode": "pr", "base": "...", "protected": ["main", "master", "..."], "branchPattern": "feat/{id}-{slug}",
              "commit": { "format": "{type}({scope}): {desc} [#{id}]", "aiAttribution": false, "needsApproval": true },
             "pr": { "draft": true } },
     "secrets": { "paths": ["**/.env", "**/.env.*", ".secrets/**"], "refs": { "EXAMPLE_TOKEN": { "env": "EXAMPLE_TOKEN" } } },
     "tickets": { "source": "github", "repo": "owner/name", "filter": { "assignee": "@me", "labels": [] }, "writeBack": "link" },
     "detection": { "options": ["manual", "schedule"], "schedule": { "every": 30, "days": ["mon","tue","wed","thu","fri"], "from": "09:00", "to": "18:00", "model": "haiku" } },
     "report": { "featuresDir": "features", "diagrams": true },
     "modes": { "default": "ask", "autoPrDraft": false, "sensitive": ["**/migrations/**", "..."] },
     "notify": { "machine": true }
   }
   ```
5. Keep Flux's working files out of git: for each repo, and for the project folder if it is itself
   a repo, add the line `.flux/` to `<repo>/.git/info/exclude` if it is not there (that file is
   local and never committed). When the features folder (`report.featuresDir`) or `flux.json`
   sits inside a repo, add them there too, unless the user wants them shared with the team. For a
   `browser` ticket source, also add the browser tool's output folder (`.playwright-mcp/`). Then, if the project folder is itself a git repo, ask whether
   `flux.json` should be committed
   (shared with the team) or added to `.gitignore` (personal). Do not do either yourself.
6. Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/check-config.js" "<project folder>"` and show its
   output. Fix anything it reports.
7. Tell the user, in four lines, which account pushes each repo, and what is now enforced: which git commands the policy hook will
   refuse in this folder, that every commit will ask for approval (if chosen), and that secret
   paths cannot be staged.
