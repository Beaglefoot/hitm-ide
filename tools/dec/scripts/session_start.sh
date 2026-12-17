#!/usr/bin/env bash
# Claude Code SessionStart hook for the dec plugin.
#
# 1. Keeps ~/.local/bin/dec (or $DEC_BIN_DIR/dec) pointing at this plugin's dec script.
#    A distributed plugin cannot extend the shell PATH, and the plugin's own path can
#    move on update, so the link is refreshed every session. An existing regular file
#    at that path is left alone.
# 2. Prints rule.md as additionalContext so Claude records the decisions it puts to
#    the user as it goes, without anyone editing their CLAUDE.md; and adr-rule.md,
#    citing ADRs in code comments, when the session's checkout has files in
#    docs/decisions/ (`dec hook session-start` reads the payload).
# Never fails the session: exits 0 whatever happens.
set -u
root="${CLAUDE_PLUGIN_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
bin_dir="${DEC_BIN_DIR:-$HOME/.local/bin}"
link="$bin_dir/dec"
if [ ! -e "$link" ] || [ -L "$link" ]; then
  mkdir -p "$bin_dir" 2>/dev/null && ln -sfn "$root/scripts/dec" "$link" 2>/dev/null
fi
python3 "$root/scripts/dec" hook session-start
exit 0
