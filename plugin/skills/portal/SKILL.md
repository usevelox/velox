---
name: portal
description: Velox ticket source for a web portal with no API, driven in a browser through the project's recipe (.velox/portal.md). "/velox:portal teach" creates the recipe together with the user; the other stages use it to list the user's tickets, read one, move its status and add a comment. Use for "/velox:portal", "teach Velox my portal", or when tickets.source is browser.
argument-hint: "[teach | list | read <ticket id or address> | status <ticket> <started|submitted> | comment <ticket> <file>]"
---

# /velox:portal — tickets from a web portal, through a browser

## Inputs
- `velox.json` via `node "${CLAUDE_PLUGIN_ROOT}/scripts/check-config.js"`: `tickets.source` must be
  `browser`; `tickets.recipe` (default `.velox/portal.md`, relative to the project folder);
  `tickets.writeBack`.
- The recipe, if it exists (format: `${CLAUDE_PLUGIN_ROOT}/docs/portal-recipe.md`).
- A browser. Velox carries its own: the Playwright tools named `mcp__plugin_velox_playwright__*`,
  which open the user's Chrome with a Velox profile that remembers sign-ins. Use them, or, when
  they are absent (e.g. in a background check), whichever Playwright browser tools are present. Never ask the user to install or configure a
  browser tool. If no browser tool responds (e.g. Chrome or Node.js is missing), say plainly what
  is missing and stop.

## Hard rules
- **Never type a password, code or token, never store one, and never submit a sign-in form**,
  even one the browser filled in by itself. The portal is a real system with the developer's
  real account: only the developer signs in. (Signing in to the developer's own
  app on a test host is a different thing: see `${CLAUDE_PLUGIN_ROOT}/docs/test-accounts.md`.)
- **When the portal shows a sign-in page**: bring the sign-in page up in Velox's browser, notify
  (`node "${CLAUDE_PLUGIN_ROOT}/scripts/notify.js" "Velox" "Please sign in to the portal in Velox's browser"`),
  and say in one line that you are waiting. Then wait without asking: check the page about every
  15 seconds (the browser's wait tool, or a fresh look at the page) for the recipe's *signed in*
  sign, for up to 10 minutes, and carry on by yourself as soon as it shows. Only if it never
  shows, ask whether to keep waiting or stop. A background check never waits: it reports
  "signed out" as it does today.
- **Only the developer's own statuses.** Velox sets only the recipe's *Started* and *Submitted*
  statuses (and undoes its own *Started* when the developer asks, see *status*), and only on tickets assigned to the developer. Never a reviewer-only status, never
  another person's ticket, never a field the recipe does not mention.
- **Attachments are read in the browser only**: look at screenshots, read documents on the page.
  Never download or save them. (The browser tool may keep its own page snapshots, e.g. in
  `.playwright-mcp/`; that folder must be excluded from git, see *teach*.)
- **Invisible to others** (`${CLAUDE_PLUGIN_ROOT}/docs/visibility.md`): comments are in the
  developer's voice and never mention Velox.
- Read the portal; change nothing except the status and comment steps below, and only when
  `tickets.writeBack` allows them.
- Never put the portal's address, data or ticket text into any file outside this project.

## teach — make the recipe with the user
1. Ask the user for the portal's address (or read it from an existing recipe) and open it.
   If a sign-in page shows, follow the sign-in rule above. Once, tell the developer in one line
   that they can save the portal password in Chrome's own password manager inside Velox's browser,
   so a later sign-in is one click on their side (Chrome fills it, they press the button).
2. Ask the user, with the question prompt where choices fit, where their assigned tickets are
   listed, which status names mean *not started*, *started*, *submitted* and *returned* (a reviewer
   sent the work back), and which belong to reviewers. Look at the page to propose answers first ("I see a 'My tasks' view with these
   columns...") and ask only what the page does not make clear, following `${CLAUDE_PLUGIN_ROOT}/docs/questions.md`.
3. Open one ticket together and find its description, comments, attachments, status control and
   comment box.
4. Write the recipe at `tickets.recipe` in the format of `docs/portal-recipe.md`, show it to the
   user in a few lines, and ask them to confirm or correct it. Keep portal data out of git: in
   every repo the project folder sits in or contains, make sure `.git/info/exclude` lists `.velox/`
   and the browser tool's own output folder (`.playwright-mcp/` for Playwright MCP), adding the
   lines with the file tools if they are missing.
5. Set `tickets.source` to `browser` in `velox.json` if it is not already.

## Who drives the browser
*teach* runs in this conversation, because it talks with the developer. **list**, **read**,
**status** and **comment** run in the browser helper (`${CLAUDE_PLUGIN_ROOT}/docs/helpers.md`),
so whole portal pages never enter this conversation: call `velox:browser` with Velox's folder, the
recipe's path, the step and what it needs (the ticket's address, the file to write or post, the
status to set). The hard rules above bind it; its own instructions repeat them. It waits for a
sign-in itself; if it answers `SIGN-IN NEEDED`, ask the developer whether to keep waiting (call
it again) or stop. If it says the portal no longer matches the recipe, try once more one effort
level higher, then tell the developer what changed and offer to update the recipe with *teach*.
Record its run (`tuning.js record`) when the stage ends.

## list — the user's open tickets
Open *My tickets* as the recipe says. Return the tickets in a *returned*, *not started* or *started* status:
id, title, status, priority, due date, address. Order: returned first, then not started before started, then priority,
then due date, then oldest. Work's Select stage proposes from this list.

A recipe without a *Returned* line was made before review rounds existed: look at the status names the
portal offers, ask the developer once which one means "sent back by the reviewer" (or "None"), and
add the line to the recipe.

## read — one ticket, as `ticket.md`
Open the ticket. Write its text in the `ticket.md` format of
`${CLAUDE_PLUGIN_ROOT}/docs/task-files.md`: `# <id> — <title>`, `Source: portal <ticket address>`,
the fields, the description, then every comment with author and date, oldest first, then one line
per attachment saying what it shows (read in the browser, not saved). Replace any secret value
with `[removed by Velox]`.

## status — move the ticket
Only when `tickets.writeBack` is `link` or `status`. Set the recipe's *Started* or *Submitted*
status with the recipe's steps (a *returned* ticket goes to *Submitted* after a review round,
through *Started* if the portal offers no direct way), then reload the ticket and confirm the new status shows. If the
ticket is in a status the recipe does not list as the step before, do not change it; tell the user.
The one way back: when the developer stops a task before any code and asks to undo the start,
set the status recorded in `task.json` "started.from" (a *not started* status), nothing else.

## comment — post a comment
Only when `tickets.writeBack` is `status`, or when the developer approved this very text in a review
round. Post the text of the given file in the comment box,
then confirm it appears on the ticket.

## After any step
Append one line to the task's `log.md` when a task is involved: what was read or changed in the
portal (never the ticket's full text).
