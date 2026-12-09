# Which account pushes a repo

A developer may be logged in to several accounts on one git host (say a work account and a
personal one). Velox works out once which account owns each repo, writes it into `velox.json`
(`repos[].account`), and uses it for every later push and pull request without asking again.
It never changes which account is active on the machine.

## Binding (Setup, or the first Ship of a repo with no `account`)
Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/accounts.js" "<project folder>"`. It checks, for each repo,
which logged-in `gh` account can push to its `origin`, without switching accounts or printing
tokens. Then, per repo:
- **Bound account can push**: nothing to do.
- **Exactly one account can push**: bind it. Write its login as `account` on that repo in
  `velox.json` and tell the user in one line ("api now pushes as <login>").
- **Several accounts can push**: ask once with the question prompt (`AskUserQuestion`), the
  active account first, and bind the answer.
- **Bound account can no longer push**: stop and tell the user. Never rebind silently.
- **No account can push**: stop; the user logs in (`gh auth login`) or asks for access.
- **Not a GitHub host, or a local remote**: no binding; git's own credentials are used as they are.

## Commit identity
Commits carry the repo's git identity (`user.name`, `user.email`), not the account. When a repo is
bound to an account that is **not** the active one and the repo has no identity of its own
(`git -C <repo> config --local user.email` is empty), ask once which name and email to commit
with. Offer the account's private address first:
`<id>+<login>@users.noreply.github.com`, with the id from `gh api users/<login> --jq .id`.
Then set it in that repo only: `git -C <repo> config user.name "<name>"` and
`git -C <repo> config user.email "<email>"`. Never change the global git config.

## Using the bound account (every command that talks to the remote)
Use this for `fetch`, `pull` and `push` alike (Implement fetches the base, Ship pushes). It does
not depend on the system keychain, so it also works in a sandboxed shell that cannot reach it.
For an `https` GitHub remote, run each such command with the bound account's token for that
command only:
```bash
GH_TOKEN="$(gh auth token --user <account>)" git -c credential.helper= -c "credential.helper=!gh auth git-credential" push -u origin <branch>
```
and prefix every `gh` command for that repo the same way:
```bash
GH_TOKEN="$(gh auth token --user <account>)" gh pr create ...
```
Fetching works the same way:
```bash
GH_TOKEN="$(gh auth token --user <account>)" git -c credential.helper= -c "credential.helper=!gh auth git-credential" fetch origin <base>
```
For a GitHub Enterprise host use `GH_ENTERPRISE_TOKEN` and `gh auth token --hostname <host> --user <account>`.
For an `ssh` remote, push as usual (the SSH key decides) and still prefix `gh` commands.

Never run `gh auth switch`, never print a token, never write one to a file or into `velox.json`.
