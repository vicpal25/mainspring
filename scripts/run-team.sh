#!/usr/bin/env bash
# Starts an interactive agent-team run: scripts/run-team.sh <experiment> [--check]
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$root/scripts/lib/node.sh"
use_pinned_node "$root" || exit 1
exec node "$root/scripts/lib/run-experiment.ts" team "$@"
