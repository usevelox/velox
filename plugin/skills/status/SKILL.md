---
name: status
description: Shows where every Velox task in this project stands, grouped into waiting for the user, in progress, and done, with PR links. Use when the user says "/velox:status", "what's in flight", or "what is waiting for me".
---

# Velox status — what is in flight and what waits for you

1. Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/status.js"` from the project folder. If it says there
   is no `velox.json`, tell the user to run `/velox:setup` and stop.
2. Show its output as it is, in a code block or as a short list. Do not add analysis.
3. If anything is waiting for the user, end with one line naming the most urgent item and the
   command that continues it (`/velox:work #<id>` for a ticket with an id, else `/velox:<stage>`
   with the task folder name).
This stage only reads; it never changes a file, a branch or a ticket. The one exception: in a project
set up when Velox was called Flux, the script first moves its files to the new names and prints one
line saying so; show that line to the developer as is, it is expected.
