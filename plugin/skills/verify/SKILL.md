---
name: verify
description: Flux stage 7, Verify. Runs each touched repo's own build, lint and test commands from flux.json, fixes failures caused by the change (at most three rounds), then starts the app on this machine (only what the change needs), tries the change in Flux's browser, and asks whether to keep the servers running, and stops with a plain explanation when it cannot. Runs automatically after Implement; use alone when the user says "/flux:verify" or "check the change".
argument-hint: "[task folder name, default: the task being implemented]"
---

# /flux:verify — prove the change works with the repo's own checks

## Inputs
- `flux.json` (via `node "${CLAUDE_PLUGIN_ROOT}/scripts/check-config.js"`) for each repo's verbs.
- The task folder: the argument, else the task Implement just worked on, else the folder whose
  `plan.md` was approved most recently. Read its `plan.md` (test plan, repos touched).
- The repos to check: those `plan.md` changes. If `flux.json` itself changed a verb, use the new one.

- `.flux/notes.md` in the project folder, if it exists: earlier lessons about running this
  project's checks (something to start first, a known slow or flaky step).

## Rules
- Every question to the user follows `${CLAUDE_PLUGIN_ROOT}/docs/questions.md`: it says why it is
  asked, and its last choice is "I don't get this question, explain it".
- Run only the verbs from `flux.json`; never invent commands. A verb that is `null` is skipped and
  reported as "not configured".
- Start the app only through `scripts/services.js` and the services in `flux.json`
  (`app.services`), never by running a server command directly: the script starts them in their
  own background processes, waits until each answers, and remembers what Flux started so it can
  stop exactly that. Anything the developer already had running is used and never stopped.
- **Fix only what the change broke.** A failure in code the change did not touch, that also fails
  without the change, is pre-existing: record it, do not fix it, and ask the user whether to go on.
- **A missing tool is not a code failure.** If a verb fails because its tool is not installed or
  not on the PATH ("command not found", missing SDK or runtime), do not spend fix rounds on it:
  record it, tell the user which tool is missing, and mark the result "not verified".
- **Never cheat a check**: do not skip, delete or weaken a test, loosen a lint rule, or add
  ignore comments to make a check pass. If a test is wrong because the behaviour changed on
  purpose (per the plan or decisions), update it and say so in the log.
- Stay inside the plan's scope while fixing; the Implement rules apply (no commits, no
  discarding work, no secrets).

## Steps
1. For each repo, in the plan's order, run `build`, then `lint`, then `test`, from the repo's
   folder. Stop a repo's run at its first failing verb.
2. If everything passes, go to step 4.
3. On a failure: read the error, find the cause, fix it within scope, and run that repo's verbs
   again from the start. That is one round. **After three rounds that still fail**, stop fixing:
   explain in plain words what still fails, the likely cause, and what you tried, notify
   (`node "${CLAUDE_PLUGIN_ROOT}/scripts/notify.js" "<task>" "Checks are failing and need you"`),
   then ask the user with the question prompt (`AskUserQuestion`): "Let me try another approach", "I'll fix
   it myself", or "Stop here". In a run with no one to ask, stop and record it.
4. **Try it in the app**, when the plan has by-hand checks a user would see (or an API change
   that can be called) and `app.services` is set:
   - Start what the change needs: `node "${CLAUDE_PLUGIN_ROOT}/scripts/services.js" start "<project folder>" --repos <repos the plan changes>`.
     It adds what those need (a web app needs the API, the API needs the database) and starts
     them in order. Say in one line what is starting; it can take a few minutes the first time.
   - If a service fails, read the error the script returns (the end of its log in
     `.flux/run/<name>.log`). A tool that is not running (for example Docker not open) or a missing
     local file is not a code failure: tell the developer in plain words what to open or add, and
     ask "It's ready, try again" / "Skip trying it" (in `auto`: skip and note it). A failure the
     change caused counts as a check failure: fix it within scope; it shares step 3's three rounds.
   - Check the address is allowed: `node "${CLAUDE_PLUGIN_ROOT}/scripts/app-check.js" "<project folder>" <page address>`.
     Open the page the plan names (or `app.url`) in Flux's browser (`mcp__plugin_flux_playwright__*`).
     If it asks to sign in, use a test account as `${CLAUDE_PLUGIN_ROOT}/docs/test-accounts.md`
     says; with none configured, ask the developer to sign in in Flux's browser and wait as the
     portal skill does. Then follow the plan's by-hand steps, compare with what they expect, and
     save a screenshot of each result in `.flux/tasks/<task>/screens/`. For an API-only change,
     call the changed endpoints on the local address instead and record the answers.
   - A step that does not behave as the plan says is a failure of the change: fix it within
     scope and try again; it shares step 3's three rounds.
   - **Keep or clean up.** In `hands-on` and `hybrid`, ask with the question prompt: "The app is
     running at <addresses>. Keep it running so you can check the change yourself, or clean up?"
     with "Keep it running (Recommended)" and "Clean up". Keep: say how to stop it later ("say
     'stop the servers'", which runs `services.js stop`). Clean up, and always in `auto`: run
     `node "${CLAUDE_PLUGIN_ROOT}/scripts/services.js" stop "<project folder>"`, which stops only
     what Flux started. Whenever the developer later says "stop the servers", run the same.
5. Append a Verify entry to `log.md` (format in `${CLAUDE_PLUGIN_ROOT}/docs/task-files.md`): every
   command run with passed or failed and a short reason, each fix made, pre-existing failures,
   the services started and whether they were kept or stopped, the app checks tried (each with
   passed or failed and its screenshot, never an account value),
   and the by-hand checks from the plan that the reviewer should still do.
6. Report the result in at most two lines (passed, or what still fails); Implement includes it
   in its summary. When run alone, also say that Ship is the next stage.
