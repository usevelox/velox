#!/usr/bin/env bash
# Builds a throwaway demo project for trying Velox safely: two small repos (go + node) with local
# bare "remotes", a develop branch, an ignored .env, and a velox.json. Nothing here is real.
# Usage: dev/make-demo.sh <target-dir>     (target must not exist)
set -euo pipefail
T="${1:?target dir}"; [ -e "$T" ] && { echo "refusing: $T exists" >&2; exit 1; }
mkdir -p "$T/remotes" "$T/project"; T="$(cd "$T" && pwd)"
git init -q --bare "$T/remotes/api.git"; git init -q --bare "$T/remotes/web.git"
cd "$T/project"
for r in api web; do
  git init -q -b main "$r"; ( cd "$r"
    git config user.email demo@example.com; git config user.name demo
    if [ "$r" = api ]; then printf 'module demo\n\ngo 1.22\n' > go.mod; printf 'package main\nfunc main(){}\n' > main.go
    else printf '{"name":"web","scripts":{"build":"echo build","test":"echo test","lint":"echo lint","dev":"echo dev"}}\n' > package.json; touch pnpm-lock.yaml; fi
    printf '.env\n' > .gitignore; git add -A; git commit -qm "init"; git branch develop
    git remote add origin "$T/remotes/$r.git"; git push -q origin main develop; git checkout -q develop )
done
echo "SECRET=do-not-stage" > api/.env
cat > velox.json <<'JSON'
{
  "version": 1,
  "project": { "name": "demo" },
  "repos": [
    { "name": "api", "path": "api", "verbs": { "build": "go build ./...", "test": "go test ./...", "lint": "go vet ./...", "run": "go run ." } },
    { "name": "web", "path": "web", "verbs": { "build": "pnpm run build", "test": "pnpm run test", "lint": "pnpm run lint", "run": "pnpm run dev" } }
  ],
  "git": { "mode": "pr", "base": "develop", "protected": ["main", "master", "develop"], "branchPattern": "feat/{id}-{slug}",
           "commit": { "format": "{type}({scope}): {desc} [#{id}]", "aiAttribution": false, "needsApproval": true } },
  "secrets": { "paths": ["**/.env", "**/.env.*", ".secrets/**"], "refs": {} },
  "tickets": { "source": "manual" },
  "detection": { "options": ["manual"] }
}
JSON
echo "Demo ready: $T/project  (remotes in $T/remotes)"
CLAUDE_BIN="${CLAUDE_BIN:-$(command -v claude || echo "$HOME/.local/bin/claude")}"
echo "Try:  cd \"$T/project\" && \"$CLAUDE_BIN\" --plugin-dir \"$(cd "$(dirname "$0")/../plugin" && pwd)\""
