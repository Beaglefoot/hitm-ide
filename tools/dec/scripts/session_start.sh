#!/usr/bin/env bash
# Claude Code SessionStart hook for dec, in the hitm plugin, which the extension
# loads into its panel's sessions.
#
# Prints rule.md as additionalContext so Claude records the decisions it puts to the
# user as it goes, without anyone editing their CLAUDE.md; and adr-rule.md, citing
# ADRs in code comments, when the session's checkout has files in docs/decisions/
# (`dec hook session-start` reads the payload). It links nothing into the home
# folder: the panel's sessions find `dec` on the PATH the extension gives them.
# Never fails the session: exits 0 whatever happens.
set -u
# The tool's folder in the hitm plugin (tools/dec/), whatever CLAUDE_PLUGIN_ROOT says.
root="$(cd "$(dirname "$0")/.." && pwd)"
python3 "$root/scripts/dec" hook session-start
exit 0
