---
name: verify
description: Velox stage 7, Verify. Runs each touched repo's own build, lint and test commands from velox.json, fixes failures caused by the change (at most three rounds), then starts the app on this machine (only what the change needs), tries the change in Velox's browser, and asks whether to keep the servers running, and stops with a plain explanation when it cannot. Runs automatically after Implement; use alone when the user says "/velox:verify" or "check the change".
argument-hint: "[task folder name, default: the task being implemented]"
---

# /velox:verify — prove the change works with the repo's own checks

## Inputs
- `velox.json` (via `node "${CLAUDE_PLUGIN_ROOT}/scripts/check-config.js"`) for each repo's verbs.
- The task folder: the argument, else the task Implement just worked on, else the folder whose
  `plan.md` was approved most recently. Read its `plan.md` (test plan, repos touched).
- The repos to check: those `plan.md` changes. If `velox.json` itself changed a verb, use the new one.

- `.velox/notes.md` in the project folder, if it exists: earlier lessons about running this
  project's checks (something to start first, a known slow or flaky step).

## Rules
- Every question to the user follows `${CLAUDE_PLUGIN_ROOT}/docs/questions.md`: it says why it is
  asked, and its last choice is "I don't get this question, explain it".
- Run only the verbs from `velox.json`; never invent commands. A verb that is `null` is skipped and
  reported as "not configured".
- Start the app only through `scripts/services.js` and the services in `velox.json`
  (`app.services`), never by running a server command directly: the script starts them in their
  own background processes, waits until each answers, and remembers what Velox started so it can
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
1. **Run the checks with the runner helper** (`${CLAUDE_PLUGIN_ROOT}/docs/helpers.md`): call
   `velox:runner` with the project folder and, for each repo in the plan's order, its folder and
   its `build`, `lint` and `test` commands from `velox.json` ("not configured" for a `null` one).
   It runs them, keeps the full output in `.velox/run/check-<repo>-<verb>.log`, and answers with
   each result and only the failing lines. Do not run the verbs in this conversation.
2. If everything passes, go to step 4.
3. On a failure: if the runner says `missing tool`, follow the rule above. Otherwise decide from
   the failing lines (and the plan) whether the change caused it; open the log only if those
   lines are not enough. Then call `velox:builder` with the job "fix these failures", the
   runner's failing lines and the log paths, and run the runner again for that repo. That is one
   round. Round one uses the builder's start effort; each later round goes one level higher
   (`tuning.js raise`). Record the builder's final effort for Implement's memory step. **After three rounds that still fail**, stop fixing:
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
     `.velox/run/<name>.log`). A tool that is not running (for example Docker not open) or a missing
     local file is not a code failure: tell the developer in plain words what to open or add, and
     ask "It's ready, try again" / "Skip trying it" (in `auto`: skip and note it). A failure the
     change caused counts as a check failure: fix it within scope; it shares step 3's three rounds.
   - Check the address is allowed: `node "${CLAUDE_PLUGIN_ROOT}/scripts/app-check.js" "<project folder>" <page address>`.
     Then call `velox:browser` with the job "app check": Velox's folder, the page address, the
     plan's by-hand steps with what each should show, the test account to use if one fits
     (`${CLAUDE_PLUGIN_ROOT}/docs/test-accounts.md`: its role and where it comes from, never a
     value you read), and `.velox/tasks/<task>/screens/` for screenshots. It answers per step,
     passed or failed. If the app asks for a sign-in no test user covers, look for a
     login in the project's secrets files (part 2 of the same file), then call the helper again
     with its file and field names; the developer allows it in one question. Only if there is none
     or they deny it, ask them to sign in in Velox's browser. If it says a page did not match
     the steps, try once more one effort level higher before counting it as a failure. For an
     API-only change, call the changed endpoints on the local address yourself (a few short
     requests) and record the answers.
   - A step that does not behave as the plan says is a failure of the change: have
     `velox:builder` fix it within scope (with the helper's answer and screenshot), then check
     again; it shares step 3's three rounds and their rising effort.
   - **Keep or clean up.** In `hands-on` and `hybrid`, ask with the question prompt: "The app is
     running at <addresses>. Keep it running so you can check the change yourself, or clean up?"
     with "Keep it running (Recommended)" and "Clean up". Keep: say how to stop it later ("say
     'stop the servers'", which runs `services.js stop`). Clean up, and always in `auto`: run
     `node "${CLAUDE_PLUGIN_ROOT}/scripts/services.js" stop "<project folder>"`, which stops only
     what Velox started. Whenever the developer later says "stop the servers", run the same.
5. Record the runner's and the browser helper's runs (`tuning.js record`). Append a Verify entry to `log.md` (format in `${CLAUDE_PLUGIN_ROOT}/docs/task-files.md`): every
   command run with passed or failed and a short reason, each fix made, pre-existing failures,
   the services started and whether they were kept or stopped, the app checks tried (each with
   passed or failed and its screenshot, never an account value),
   and the by-hand checks from the plan that the reviewer should still do.
6. Report the result in at most two lines (passed, or what still fails); Implement includes it
   in its summary. When run alone, also say that Ship is the next stage.
