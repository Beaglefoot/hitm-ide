---
id: 20261217-102430
status: replaced by 20261221-091350
date: 2026-12-17
topic: terms
origin: session ba018f58 #5
---
# The `terms` folder came over whole: the tool, its tests, and the plugin around it

`tools/terms/` holds everything agent-skills kept in its `skills/terms/`: the script,
its data files and Pygments wheel, its tests, and the Claude Code plugin around it
(`SKILL.md`, `rule.md`, the hooks, `session_start.sh`, `plugin.json`), plus a
README of its own and the `pyproject.toml` that packages it.

## Why
With only the tool moved, the skill text and the hooks would have stayed in
agent-skills and been changed in two places. With the whole folder here, this
repository is the only source and agent-skills copies one folder.
