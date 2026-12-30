#!/usr/bin/env bash
# Entry point for every gate hook. Logic lives in gate.ts.
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
source "$root/scripts/lib/node.sh"
if ! use_pinned_node "$root"; then
  # Claude cannot install Node, so blocking would loop. Record the bypass and show an error.
  log="${MAINSPRING_GATE_LOG:-$root/.claude/state/gate-outcomes.jsonl}"
  mkdir -p "$(dirname "$log")"
  printf '{"at":"%s","event":"unknown","actor":"unknown","scope":"none","outcome":"bypassed","reason":"Pinned Node version is not installed"}\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >>"$log"
  exit 1
fi
exec node "$root/.claude/hooks/gate.ts"
