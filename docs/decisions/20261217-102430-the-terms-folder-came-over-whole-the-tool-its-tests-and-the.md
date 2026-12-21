---
id: 20261217-102430
status: active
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

## Amended 2026-12-21

origin: session 3f45737e-704c-49fa-9c8c-fde22aa62ec9 #15 and #18

The plugin's parts no longer live in `tools/terms/`: they belong to the one `hitm`
plugin over `tools/`, its manifest in `tools/.claude-plugin/`, the skill in
`tools/skills/terms/`, the hooks in `tools/hooks/hooks.json`. `tools/terms/` keeps the
tool's script and modules, its data files, its rule (`rule.md`, which its SessionStart
hook reads), its tests, a README and the `pyproject.toml` that packages it; the
Pygments wheel moved to `tools/places/`, which reads code comments. `tools/dec/` is
laid out the same way, keeping `rule.md` and `adr-rule.md`.

## Why
A Claude Code plugin installs from one folder, and the tools ship together as one
plugin, whose skills, hooks and manifest are found where Claude Code looks in that
folder. A rule is read by its tool's own hook, so it stays with the tool.
