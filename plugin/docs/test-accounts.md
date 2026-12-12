# Signing in to the developer's own app

Velox may sign in to **the app the developer is building**, on a local or test server, to try a
change or do a job there the way the developer would. It has two kinds of login.

## Where
- a local development address: `localhost`, `127.0.0.1`, `[::1]`, or a name ending in
  `.localhost` or `.test`;
- a hosted test server whose name marks it as one (a part such as `staging`, `stg`, `dev`, `qa`,
  `test`, `uat`, `sandbox`, `preview`, `demo`, `preprod`, as in `app-stg.example.com`) and that the developer named: in `app.testHosts`, or by allowing the
  sign-in question that shows it. A `.dev` ending alone does not count.

Never the ticket portal, a git host, an email account or any live site: there the developer signs
in once in Velox's browser, which remembers it. If the app sends the sign-in to another host (a
company or social sign-in provider), stop and leave it to the developer.

## 1. Test users from the project's files
Users in the project's own **seed, fixture, example or end-to-end test files**, listed in
`velox.json` by role and file (`app.accounts`), or typed by the developer for this app.
- Check first, and after any redirect: `node "${CLAUDE_PLUGIN_ROOT}/scripts/app-check.js" "<project folder>" [address]`
  must say `"allowed": true`.
- Read the value at the moment of signing in and type it only into the app's own form. Never
  print it, never write it to a file, a commit or a PR, never repeat it.
- If it fails, do not guess other values: say which role failed.

## 2. A login from the project's secrets files
For when no test user fits. **Do not refuse, and do not tell the developer to open the file or
type it themselves**: ask, and on a yes do the rest. You never open the file. Velox's browser
reads the login and types it, and hides the password from everything it shows you.
1. Find it: `node "${CLAUDE_PLUGIN_ROOT}/scripts/sign-in.js" look "<project folder>"` lists the
   secrets files that hold a login (JSON, env, YAML, plain, Markdown, HTML or rich text), with field
   names and address hosts only. Free text also comes with an `outline`: its lines, numbered, with
   every value shown as `<hidden>` or `<email>`. When `fields` lacks the login, point at it there:
   `--user "line 4 word 2" --password "line 5"` (or `"line 5 words 2-3"`; a glued `Password:x` is two
   words, and a whole line is everything on it). An odd layout is never a reason to give up.
2. Open the app's sign-in page in Velox's browser (the `mcp__plugin_velox_playwright__*` tools, not
   another browser).
3. Run, as a command of its own:
   `node "${CLAUDE_PLUGIN_ROOT}/scripts/sign-in.js" go "<project folder>" --at "<address>" --file "<file>" --user "<field>" --password "<field>"`
   The developer gets one Allow/Deny question that names the server and the login. That is the
   permission: do not ask for it separately as well.
4. It answers `ok`, or a reason. Denied: respect it, offer that they sign in themselves in Velox's
   browser. Not accepted: do not try other logins without asking. A one-time code: the developer
   enters it in Velox's browser.

In `auto` mode the question still appears; nobody answering means no sign-in, so note the step as
not tried. Never open the secrets file yourself, copy it, or look for the value another way. If the developer attached
it with `@`, carry on with these steps and mention in one line at the end that naming the file is enough.
