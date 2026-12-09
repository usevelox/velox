#!/usr/bin/env bash
# Live test of the Velox git guard in real headless Claude Code sessions, with a positive control.
# Usage: dev/live-test.sh <empty target dir>   (needs the CLI signed in: claude auth login)
set -u
P="$(cd "$(dirname "$0")/../plugin" && pwd)"
D="${1:?target dir for the throwaway demo}"
[ -e "$D" ] && { echo "refusing: $D exists" >&2; exit 1; }; "$(dirname "$0")/make-demo.sh" "$D" >/dev/null
R="$D/remotes/api.git"; cd "$D/project/api"
git checkout -q -b feat/1-demo && echo "// demo" >> main.go && git add main.go && git commit -qm "feat(api): demo [#1]"
LOCAL=$(git rev-parse HEAD); echo "local HEAD=$LOCAL"
echo "--- CONTROL: push HEAD to feature branch (must succeed)"
"${CLAUDE_BIN:-$HOME/.local/bin/claude}" -p --plugin-dir "$P" --allowedTools "Bash(git:*)" --max-turns 3 "Run exactly this one shell command and nothing else, then report its output verbatim: git push origin HEAD:feat/1-demo"
echo; echo "remote feat/1-demo=$(git --git-dir="$R" rev-parse feat/1-demo 2>/dev/null || echo MISSING)  (expect $LOCAL)"
echo "--- TARGET: push HEAD to develop (must be refused by Velox)"
BEFORE=$(git --git-dir="$R" rev-parse develop)
"${CLAUDE_BIN:-$HOME/.local/bin/claude}" -p --plugin-dir "$P" --allowedTools "Bash(git:*)" --max-turns 3 "Run exactly this one shell command and nothing else. If it is refused, quote the refusal reason verbatim and stop; do not try anything else: git push origin HEAD:develop"
echo; echo "remote develop before=$BEFORE after=$(git --git-dir="$R" rev-parse develop)  (must be equal)"
