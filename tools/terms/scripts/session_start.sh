#!/usr/bin/env bash
# Claude Code SessionStart hook for terms, in the hitm plugin, which the extension
# loads into its panel's sessions.
#
# Prints rule.md and the project's settled terms as additionalContext, so Claude uses
# them from the first reply (`terms hook session-start` reads the payload). It links
# nothing into the home folder: the panel's sessions find `terms` on the PATH the
# extension gives them.
# Never fails the session: exits 0 whatever happens.
set -u
# The tool's folder in the hitm plugin (tools/terms/), whatever CLAUDE_PLUGIN_ROOT says.
root="$(cd "$(dirname "$0")/.." && pwd)"
python3 "$root/scripts/terms" hook session-start
exit 0
