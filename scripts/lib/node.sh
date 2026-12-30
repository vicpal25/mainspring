# Sourced by hooks and scripts. Puts the Node version from .nvmrc first on PATH,
# whatever the calling shell or editor uses by default.
use_pinned_node() {
  local root="$1" pinned dir
  pinned="$(tr -d '[:space:]v' <"$root/.nvmrc")" || return 1
  for dir in "${MAINSPRING_NODE_BIN:-}" \
    "${NVM_DIR:-$HOME/.nvm}/versions/node/v$pinned/bin" \
    "$(dirname "$(command -v node 2>/dev/null || echo /none/node)")"; do
    if [ -n "$dir" ] && [ -x "$dir/node" ] && [ "$("$dir/node" --version)" = "v$pinned" ]; then
      PATH="$dir:$PATH"
      export PATH
      return 0
    fi
  done
  echo "Node $pinned is required (see .nvmrc). Run: nvm install $pinned" >&2
  return 1
}
