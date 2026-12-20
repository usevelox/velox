---
name: ship
description: Velox stage 8, Ship. Commits a verified task once per repo (the user approves each commit), pushes the feature branch and opens a linked pull request per repo, exactly as the project's git policy allows. Use after Implement and Verify, or when the user says "/velox:ship" or "ship it".
argument-hint: "[task folder name] [ship anyway]"
---

# /velox:ship — commit, push and open the pull request

## Inputs
- `velox.json` via `node "${CLAUDE_PLUGIN_ROOT}/scripts/check-config.js"`: `git.mode`, `git.base`,
  `git.commit` (format, AI attribution, approval) and `git.pr.draft`.
- The task folder: the argument, else the task implemented most recently. Read `ticket.md`,
  `plan.md`, `decisions.md` and `log.md` (files described in `${CLAUDE_PLUGIN_ROOT}/docs/task-files.md`).

## Before anything: may this task ship?
- `plan.md` must say `Status: approved`.
- The latest Verify entry in `log.md` must say every check passed. If Verify failed, was
  "not verified", or never ran, stop and say why, unless the user said "ship anyway" (in the
  argument or in chat). Then record "shipped without passing checks: <reason>" in the log and
  put it at the top of the PR description.
- Each repo must be on the branch named in the plan. Never commit on a protected branch.

## Rules
- **Push as the repo's account.** Follow `${CLAUDE_PLUGIN_ROOT}/docs/accounts.md`: use the
  account bound in `velox.json` (`repos[].account`) for every push and `gh` command of that repo,
  for that command only. If the repo has none yet, bind it now as that document says, so later
  ships never ask. Never switch the active account, never print a token.
- **Stage by name.** `git -C <repo> add -- <file> ...` with the files this task changed (from the
  plan and the Implement log), written out in the command. Never `git add -A`, `.` or `-u`, and
  never a computed list (no pipes, `xargs`, `awk` or temp files). A changed file the task did not
  make is left out and mentioned to the user.
- **Keep the commit command short and alone**, because the developer reads it in the approval
  prompt: write the message to `.velox/tasks/<task>/commit-<repo>.txt`, then run only
  `git -C <repo> commit -F <that file>`, with the description "Commit <n> files to <branch>".
  Staging is its own, earlier command.
- **AI attribution follows `git.commit.aiAttribution`**: when it is `false`, no co-author or
  "generated with" line in commits, PR titles or PR descriptions.
- The git guard asks the user before each commit when `needsApproval` is on, except in `auto`
  and `hybrid` tasks (`task.json`), where the user chose to let Velox commit: that permission
  prompt, when it appears, is the approval. If the user declines it, stop and ask what to change; do not retry.
- No force pushes, no rewriting history, no merging. Ship never merges a pull request.
- Write PR text for a reviewer who never saw the chat. Never put a secret value in it.
- **No portal details in PR text.** When tickets come from a portal (`tickets.source: browser`),
  name the ticket by its id and title only: never the portal's address, a ticket link, or text
  the portal shows that the ticket does not need. Write the description to its file, check it
  against this rule, then create the PR; a PR's first version stays in its edit history.
- **Invisible to others**: follow `${CLAUDE_PLUGIN_ROOT}/docs/visibility.md`. Velox's name appears
  nowhere in commits, branches or PRs.

## Steps (per repo, in the plan's order)
1. **Commit.**
   - Build the message from `git.commit.format`: `{type}` is `feat`, `fix`, `refactor`, `test`,
     `docs` or `chore` by the nature of the ticket; `{scope}` is the area changed (short);
     `{desc}` is an imperative summary under 70 characters; `{id}` is the ticket id. With no
     ticket id, drop the `{id}` part with the brackets or separator around it. Add a body of
     2–4 lines saying what changed and why.
   - Show in chat, at most three lines: the repo, the files, the commit subject. Then stage the
     files (one command), write the message file, and run the commit (a second command). The
     approval prompt appears on the commit and says in plain words what is committed where.
2. **Stop by mode.** `local-only`: stop after the commit. `patch`: write
   `git format-patch <base>..HEAD` into `.velox/tasks/<task>/patches/<repo>/`, then stop; never
   push. `branch-only` and `pr`: go on.
3. **Push** as the bound account (command in `docs/accounts.md`), or `git push -u origin <branch>`
   when the repo has no binding (not on GitHub, or an `ssh` remote). If it fails (no access, wrong account, rejected),
   stop and explain in plain words; do not try another way.
4. **Pull request** (`pr` mode only). Find the host from the `origin` URL.
   - **GitHub:** run every `gh` command with the bound account's token (see `docs/accounts.md`).
     If a PR already exists for the branch (`gh pr view <branch>`), update its
     description instead of opening another. Otherwise write the description to
     `.velox/tasks/<task>/pr-<repo>.md` and run
     `gh pr create --base <base> --head <branch> --title "<commit subject>" --body-file <that file>`,
     adding `--draft` when the task's mode calls for a draft (`git.pr.draft`, or
     `modes.autoPrDraft` in auto mode; see `${CLAUDE_PLUGIN_ROOT}/docs/modes.md`).
   - **Other hosts** (Bitbucket, Azure DevOps, GitLab and the rest): pushing is all Ship does.
     Give the user the host's "new pull request" link for the branch and the description file
     to paste, and say that a draft must be set by hand if the host supports it.
5. **Description.** If the repo has a PR template (`.github/pull_request_template.md`,
   `.github/PULL_REQUEST_TEMPLATE.md`, `PULL_REQUEST_TEMPLATE.md`, `docs/pull_request_template.md`,
   or one under `.github/PULL_REQUEST_TEMPLATE/`), fill in its sections, and still add the
   "Closes" line when write-back allows it, and the points to confirm (below) when there are any. Otherwise use:
   ```markdown
   ## Summary
   <2-3 sentences from plan.md "In short">

   ## Ticket
   <id and title, with a link if the ticket has one; "untracked" otherwise>
   <for a GitHub issue with tickets.writeBack "link" or "status": "Closes #<n>", or
    "Closes owner/name#<n>" when the issues live in another repo>

   ## Changes
   - <file>: <what, one line>

   ## How to test
   1. <the by-hand checks from plan.md>

   ## Checks run
   - <each Verify command and its result>

   ## Points to confirm
   <only when plan.md lists assumptions: each one as the developer would write it ("I assumed
    attachments are listed newest first; happy to change it"); otherwise leave the section out>

   ## Related pull requests
   <links to this task's PRs in other repos and the order to merge them, or "None">
   ```

## Review round
When the review stage (`${CLAUDE_PLUGIN_ROOT}/skills/review/SKILL.md`) sends you here, the rules above
hold, with these differences:
- `review-<n>.md` must say `Status: approved` (instead of the plan) and the Verify entry of this
  round must have passed.
- Commit as usual with a subject that says what changed for the reviewer, not "address review
  comments" alone. Always a new commit, never an amended one. Push to the same branch, as the repo's
  bound account (never a plain `git push` when one is set).
- Do not open a pull request, and do not move the ticket or run Report: the review stage goes on.
  Update the PR description only where the fixes made it untrue.
- Append a Ship entry to `log.md` with the commit, then return to the review stage's next step.

## After every repo is done
- If the task opened more than one PR, edit each one's description so "Related pull requests"
  links the others and says the merge order (the plan's order of work). On GitHub use
  `gh pr edit <number> --body-file <file>`, as each repo's own account.
- Append a Ship entry to `log.md`: commits (repo, short hash, subject), branches pushed, PR links
  or the links the user must open, anything left out of a commit.
- When `tickets.source` is `browser` and `tickets.writeBack` is `link` or `status`, move the
  ticket to its *Submitted* status (*status* step of `${CLAUDE_PLUGIN_ROOT}/skills/portal/SKILL.md`).
- Notify: `node "${CLAUDE_PLUGIN_ROOT}/scripts/notify.js" "<task>" "Pull request opened: <link>"`.
- In chat, at most four lines: the PR link per repo (or the manual link), and draft or ready.
- Continue with the Report stage: read and follow `${CLAUDE_PLUGIN_ROOT}/skills/report/SKILL.md`
  for this task, unless the user asked to stop after shipping.
