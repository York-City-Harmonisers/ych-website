#!/bin/bash
# Gets a Claude Code cloud session ready to work: dependencies, and the members'
# area's local database with its made-up people. Run by the SessionStart hook in
# .claude/settings.json. Does nothing on anyone's own computer.
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "$(dirname "$0")/.."

# What a hook prints goes to Claude, so keep it to the last line and any errors.
exec 3>&1 1>&2

export CI=1 WRANGLER_SEND_METRICS=false

# Sessions run this again when they resume: only reinstall if the lockfile changed.
stamp=node_modules/.cloud-setup
if ! sha256sum --check --status "$stamp" 2>/dev/null; then
  npm ci --no-audit --no-fund
  sha256sum package-lock.json > "$stamp"
fi

[ -f .dev.vars ] || cp .dev.vars.example .dev.vars
npx wrangler d1 migrations apply ych-members --local
npx wrangler d1 execute ych-members --local --file scripts/seed-local.sql

echo "Cloud setup done: dependencies installed, local members' database ready." >&3
