---
name: sign-in
description: Signs in to the developer's own app on a local, staging or other test server with a login kept in the project (a test user, or an entry in a secrets file such as .secrets), after one Allow/Deny question, without the password ever being shown to Claude. Use whenever a job needs a signed-in page of the project's app, when the user says "sign in to staging", "use the credentials in .secrets", "log in yourself", or instead of asking the user to open a credentials file or type a login.
---

# Velox sign-in

The developer should only have to say yes. Follow `${CLAUDE_PLUGIN_ROOT}/docs/test-accounts.md`.

1. **Server.** Which address? Take it from the request, `app.url` and `app.testHosts` in
   `velox.json` (`node "${CLAUDE_PLUGIN_ROOT}/scripts/check-config.js"`), an address host the `look`
   step shows, or the project's guides. Ask only if none of these has it.
2. **Login.** A test user that fits (`app.accounts`) first. Otherwise run the `look` step and pick
   the entry that matches the server and the role the job needs, from `fields` or, when the
   layout is unusual, from the `outline` by line and word. Several fit equally: ask which,
   by name, following `${CLAUDE_PLUGIN_ROOT}/docs/questions.md`. None: say where you looked and
   ask where the login is kept.
3. **Sign in.** Open the page in Velox's browser and run the `go` step. Say in one line before it:
   what you are about to sign in to, and that a permission question follows.
4. **Carry on** with the job in the same browser, which stays signed in. Report what you did there,
   never a login value.

On a live site or the ticket portal, open the page in Velox's browser and ask the developer to sign in
there once; it is remembered. Say so in one line, without a lecture.

Signing in gives access, not permission for everything behind it: an action the developer did not
ask for that reaches people or changes data (sending messages, running a campaign, deleting) is
still asked first.
