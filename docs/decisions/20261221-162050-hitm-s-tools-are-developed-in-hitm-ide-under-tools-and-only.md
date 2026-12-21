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

## Amended 2026-12-21

origin: session a167aa57-629d-4ad9-ac63-b8de412dac9d message aa5ecfc4-5ad0-40bf-8425-46f0aa5d1d1c

hitm-ide's own checkout is the one exception: Claude Code sessions started in it,
terminal sessions included, load `tools/` as the `hitm` plugin, so the people who
develop HITM's tools use the versions they are changing. The setup is local to the
developer's checkout and nothing of it is tracked: `.claude/settings.local.json`
turns on `hitm@hitm` from a marketplace file at the checkout's root,
`.claude-plugin/marketplace.json`, kept out of git by `.git/info/exclude`, which
names `./tools` as the plugin; turns off the user's own `dec@skills-dir` and
`terms@skills-dir` for this project only; and puts `tools/dec/scripts` and
`tools/terms/scripts` first on the shell's PATH with a SessionStart hook. The plugin
loads from the folder in place, so a change to `tools/` reaches the next session.
Every other project, and every session started elsewhere, keeps what the user has
installed. The panel's sessions are unchanged: they turn off `hitm@hitm` and keep
the copy the extension ships.

## Why
Developing the tools in hitm-ide while its own sessions ran the user's older copies
meant `/dec` and `dec` in the repository lacked what had just been built here, such
as `dec promote --amends`. The reason the plugin reaches only the panel's sessions
still holds: an install for the user reached every session on the machine. A
project-local setup that nothing outside the checkout reads keeps that boundary.
Loading the plugin through `CLAUDE_CODE_PLUGIN_DIRS` in the settings' `env` was
tried and did not load it; a project skill in `.claude/skills/` would lose to the
user's personal skill of the same name; a marketplace folder reached through a
symlink would not have its hooks read. Naming the marketplace `hitm` makes the
plugin's id `hitm@hitm`, which the panel already turns off in its sessions, so they
do not get it twice.
