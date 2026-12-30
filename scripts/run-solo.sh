#!/usr/bin/env bash
# Starts an interactive single-session run: scripts/run-solo.sh <experiment> [--check]
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$root/scripts/lib/node.sh"
use_pinned_node "$root" || exit 1
exec node "$root/scripts/lib/run-experiment.ts" solo "$@"
