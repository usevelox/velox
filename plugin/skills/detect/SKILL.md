---
name: detect
description: Turns Flux's ticket watching on or off for this project. "/flux:detect on" installs a background job on this machine that checks the ticket source every N minutes during working hours and notifies the developer of new tickets; "off" removes it; "status" shows it; "now" runs one check. Use for "/flux:detect", "watch for new tickets", "stop checking".
argument-hint: "on | off | status | now"
disable-model-invocation: true
---

# /flux:detect — notice new tickets by themselves

Detection only **notices and notifies**. It never starts work, never changes a ticket, and never
reads anything but the ticket list. The developer starts the work with `/flux:work <ticket>`.

## Inputs
- `flux.json` via `node "${CLAUDE_PLUGIN_ROOT}/scripts/check-config.js"`: `tickets.source` and
  `detection` (`options`, `schedule.every` minutes, `schedule.days`, `schedule.from`/`to`,
  `schedule.model` for portal checks).
- `tickets.source` must be `github` or `browser`. With `manual` there is nothing to watch: say so.
  With `browser`, the portal recipe must exist (`/flux:portal teach` first).

## on
1. Confirm the schedule with the question prompt (`AskUserQuestion`, rules in `${CLAUDE_PLUGIN_ROOT}/docs/questions.md`): how often (every 30 minutes
   recommended), which days, which hours (local time). Show what is in `flux.json` first.
2. Explain in two lines what will be installed and ask for an explicit yes with the question
   prompt ("Install the background check?", choices "Install (Recommended)" / "Not now"):
   - macOS: a LaunchAgent in `~/Library/LaunchAgents`; Windows: a Task Scheduler task;
     Linux: a line in the user's crontab. It runs while the user is logged in, Claude Code open
     or not.
   - For a portal, each check is a short hidden Claude run on the `schedule.model` model and uses
     a little of the user's Claude usage; GitHub checks use none.
3. On yes: add `schedule` to `detection.options` and write the schedule into `flux.json`; run
   `node "${CLAUDE_PLUGIN_ROOT}/scripts/schedule.js" install "<project folder>"`; then run one
   check now with `node "${CLAUDE_PLUGIN_ROOT}/scripts/detect-check.js" "<project folder>" --force`
   so the user sees the "watching" notification and the tickets already open.
4. For a portal: remind the user that the background check uses the browser tool's saved sign-in;
   if it expires, Flux notifies once a day and they sign in again (e.g. with `/flux:portal list`).

## off
Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/schedule.js" remove "<project folder>"` and remove
`schedule` from `detection.options`. Say it in one line.

## status
Run `schedule.js status` and show the last five lines of `.flux/detect/events.md`.

## now
Run `detect-check.js "<project folder>" --force` and show its result in one line.
