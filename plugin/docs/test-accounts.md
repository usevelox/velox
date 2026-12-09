# Test accounts: signing in to the developer's own app

Velox may sign in to **the app the developer is building**, to try a change in the browser the way
the developer would. It never signs in anywhere else.

## Where
Only where `node "${CLAUDE_PLUGIN_ROOT}/scripts/app-check.js" "<project folder>" [address]` says
`"allowed": true`:
- a local development address: `localhost`, `127.0.0.1`, `[::1]`, or a name ending in
  `.localhost` or `.test`;
- a hosted test server the developer named in `app.testHosts`, whose name marks it as one
  (`staging.`, `dev-`, `qa.`, `test`, `uat`, `sandbox`, `preview`...). A `.dev` ending alone does
  not count.

Check before every sign-in, including after the page redirects: if the sign-in form is on another
host (for example a company or social sign-in provider), stop and leave the sign-in to the
developer. Never the ticket portal, a git host, an email account or any live site.

## Which accounts
Only test users from the project's own **seed, fixture, example or end-to-end test files**,
listed in `velox.json` by role and file (`app.accounts`), or typed by the developer for this app.
Never from a secrets file (`.secrets/`, `.env`, keys), never the developer's real password, and
never an account marked live or production.

## How
- Read the value from its file at the moment of signing in. Never print it in chat, never write it
  to a task file, a log, a commit or a PR, and never repeat it in a summary.
- Type it only into the app's own sign-in form on an allowed address.
- If the sign-in fails, do not guess other values: say which role failed and ask.
