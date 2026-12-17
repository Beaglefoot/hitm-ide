#!/usr/bin/env bash
# Claude Code SessionStart hook for the terms plugin.
#
# 1. Keeps ~/.local/bin/terms (or $TERMS_BIN_DIR/terms) pointing at this plugin's
#    terms script. A distributed plugin cannot extend the shell PATH, and the
#    plugin's own path can move on update, so the link is refreshed every session.
#    An existing regular file at that path is left alone.
# 2. Prints rule.md and the project's settled terms as additionalContext, so Claude
#    uses them from the first reply (`terms hook session-start` reads the payload).
# Never fails the session: exits 0 whatever happens.
set -u
root="${CLAUDE_PLUGIN_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
bin_dir="${TERMS_BIN_DIR:-$HOME/.local/bin}"
link="$bin_dir/terms"
if [ ! -e "$link" ] || [ -L "$link" ]; then
  mkdir -p "$bin_dir" 2>/dev/null && ln -sfn "$root/scripts/terms" "$link" 2>/dev/null
fi
python3 "$root/scripts/terms" hook session-start
exit 0
