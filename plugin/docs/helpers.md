# Flux's helpers

Every reply in a Claude Code conversation re-reads the whole conversation so far, so a long
conversation costs more with every step. Flux keeps the main conversation small: the heavy
work (reading code, writing code, running checks, driving the browser, writing the report) runs
in **helpers**, each in its own short conversation, and only a short result comes back.
Talking with the developer, Clarify and Plan stay in the main conversation, because helpers
cannot ask the developer anything. They work from `code-map.md` and the study; when they need a
fact from the code that the map lacks, they ask `flux:reader` for it (a short, named question)
instead of searching the repos themselves. Each helper has only the tools its job needs, so it
starts small (about 7k tokens against the main conversation's tens of thousands).

| Helper | Does | Model | Starts at effort |
|---|---|---|---|
| `flux:reader` | Reads the code a ticket touches, writes `code-map.md` | Opus | medium |
| `flux:builder` | Writes the planned code; fixes what the checks report | Opus | medium |
| `flux:runner` | Runs build, lint and test; answers with the failures only | Opus | low |
| `flux:browser` | Reads the portal; tries the change in the running app | Opus | low |
| `flux:writer` | Writes the feature report, its index row and the lessons | Opus | low |

Effort is how much the model thinks before it answers; it does not change the model.

## Calling a helper
Use the Agent tool with `subagent_type` `flux:<helper>`, in the foreground (wait for it; if it
starts in the background anyway, wait for its completion notice and never poll for its files), and
pass `effort` from:
`node "${CLAUDE_PLUGIN_ROOT}/scripts/tuning.js" get "<project folder>" <helper>`
(add `--large` for the builder when the plan is large: more than one repo, more than about ten
files, or a database change). A helper knows nothing of this conversation, so the prompt names
everything it needs: Flux's folder (`${CLAUDE_PLUGIN_ROOT}`, written out), the project folder,
the task folder, the repos (name, path, branch), the paths it must never open (`secrets.paths`
from `flux.json`, plus `.env` files and `.secrets` folders), for the builder the paths that need
the developer's approval (`modes.sensitive`), and the exact job. Read its answer, not its work:
open a file it wrote only when the stage needs the detail.

## When a helper struggles, raise its effort
- `flux:builder` in Verify: each fix round after a failed one runs one level higher
  (`tuning.js raise <level>`), so the three rounds go, for example, medium → high → xhigh.
- `flux:browser`: if it reports that a page did not match (it could not find what the recipe or
  the steps describe), try once more one level higher before telling the developer.
- `flux:reader`: if its code map misses what Study needs, ask again one level higher, naming
  what is missing.
- A helper that answers `DECISION NEEDED:` is not struggling: ask the developer in the main
  conversation (`${CLAUDE_PLUGIN_ROOT}/docs/questions.md`), record the answer in `decisions.md`,
  then call the helper again with the answer.

## Remember what worked
At the end of each stage that used a helper, record its run:
`node "${CLAUDE_PLUGIN_ROOT}/scripts/tuning.js" record "<project folder>" <helper> <task> <effort it started at> <effort it ended at>`.
The memory is `<project folder>/.flux/tuning.json`. When two of the last three runs had to go
higher, that helper starts one level higher in this project; five runs in a row that never did
bring it back down, never below the table above. When the answer says `"changed": true`, add one
line to `.flux/notes.md` with its reason ("The builder now starts at high effort here: needed
more effort in 2 of the last 3 tasks").

## What a task cost
Report runs `node "${CLAUDE_PLUGIN_ROOT}/scripts/cost.js" "<project folder>" <task>` and shows its
`line`: tokens since the task started, by main conversation and helper. It is an estimate read
from Claude Code's own logs, and counts anything else run in the same project folder meanwhile.

The `CLAUDE_CODE_EFFORT_LEVEL` environment variable, if the developer set it, overrides every
helper's effort.
