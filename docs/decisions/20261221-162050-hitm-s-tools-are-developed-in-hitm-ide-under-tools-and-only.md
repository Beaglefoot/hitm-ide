---
id: 20261221-162050
status: active
date: 2026-12-21
topic: architecture
origin: session 9874daee-b3e2-40b0-ba6a-2de184497e0a message 1b8a4368-82db-4049-bdcd-393e2442acad
gist: "agree with all, undo the home folder first"
---
# HITM's tools are developed in hitm-ide under tools/, and only the panel's sessions load them, as the hitm plugin

The tools HITM is built on (`places`, `terms`, `dec`) live in this repository, side
by side under `tools/`, one folder each, and are developed, tested and released here;
changes are not made anywhere else first. `tools/` is one Claude Code plugin, `hitm`,
holding all three tools with their skills, rules and hooks.

Only the extension loads it, and only into the sessions its panel starts: the build
copies the plugin into `dist/plugin`, and each panel session loads that copy through
the Agent SDK's `plugins` option. In those sessions the extension turns off any `dec`,
`terms` or `hitm` plugin installed for the user, so the rules are not injected twice.
Nothing is installed for the user: no marketplace lists the plugin, and its hooks link
nothing into the home folder.

Claude run in a terminal gets no skill, hook or rule from it, VS Code's terminals
included: those get only the tools the extension ships, first on PATH (ADR
20261217-102448).

## Why
Installing the plugin for the user reached every Claude Code session on the machine,
not only HITM's: it replaced the user's own `/dec` and `/terms` in unrelated
projects, and broke a session that was running when the install changed under it.
The tools serve HITM, so their skills and hooks belong to the sessions HITM starts;
a user who wants them elsewhere keeps their own copy, which the panel's sessions
then turn off. One plugin over `tools/` still gets every tool to the panel with
nothing copied by hand, and `terms` needs `places` beside it.
