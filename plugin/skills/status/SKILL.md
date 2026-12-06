---
name: status
description: Shows where every Flux task in this project stands, grouped into waiting for the user, in progress, and done, with PR links. Use when the user says "/flux:status", "what's in flight", or "what is waiting for me".
---

# Flux status — what is in flight and what waits for you

1. Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/status.js"` from the project folder. If it says there
   is no `flux.json`, tell the user to run `/flux:setup` and stop.
2. Show its output as it is, in a code block or as a short list. Do not add analysis.
3. If anything is waiting for the user, end with one line naming the most urgent item and the
   command that continues it (`/flux:work #<id>` for a ticket with an id, else `/flux:<stage>`
   with the task folder name).
This stage only reads; it never changes a file, a branch or a ticket.
