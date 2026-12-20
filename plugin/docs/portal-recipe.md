# Portal recipe (template)

A web portal with no API becomes a Velox ticket source through a **recipe**: a short file that
tells Velox how to use that portal in a browser. It lives in the project, at `tickets.recipe`
(default `.velox/portal.md`), which is kept out of git. It is never part of the plugin.

The recipe holds **no secrets**: no passwords, tokens or cookies. The developer signs in
themselves; the browser profile remembers the session.

```markdown
# Portal recipe: <portal name, as the developer calls it>
Address: <URL of the page to start from>
Browser: Velox's built-in browser (or the name of another browser tool the project uses)

## Signed in?
<what the page shows when signed in, and what it shows when not (a sign-in form, a redirect)>

## My tickets
<how to reach the list of tickets assigned to the developer: menu path, saved filter, view name>
<the columns that matter: id, title, status, priority, due date, and how each is shown>

## A ticket
<how to open one from the list, and where its description, comments and attachments are>
<the ticket's own address pattern if it has one, e.g. <base>/tasks/<id>>

## Statuses
- Not started: <status name(s) of new work, e.g. "New">
- Started: <status Velox sets when coding begins, e.g. "In Progress">
- Submitted: <status Velox sets when the pull request opens, e.g. "Under Review">
- Returned: <status that means the reviewer sent it back, e.g. "Returned"; or "None">
- Reviewer only (Velox never sets these): <e.g. "Approved", "Done", "Closed">

## Changing the status
<the control and steps: a dropdown, a button, a drag on a board; and how to confirm it saved>

## Adding a comment
<where the comment box is and how to post; whether the portal supports formatting or links>

## Notes
<anything else: slow pages, pagination, a project or tenant selector to set first>
```
