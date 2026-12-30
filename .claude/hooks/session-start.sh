#!/usr/bin/env bash
# Makes Claude's own shell commands use the pinned Node version.
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
source "$root/scripts/lib/node.sh"
use_pinned_node "$root" || exit 1
if [ -n "${CLAUDE_ENV_FILE:-}" ]; then
  printf 'export PATH=%q:"$PATH"\n' "$(dirname "$(command -v node)")" >>"$CLAUDE_ENV_FILE"
fi
