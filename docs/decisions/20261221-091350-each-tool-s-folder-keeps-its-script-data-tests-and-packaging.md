---
id: 20261221-091350
status: active
date: 2026-12-21
topic: architecture
origin: session 3f45737e #15
---
# Each tool's folder keeps its script, data, tests and packaging; the plugin's parts are the hitm plugin's

`tools/places/`, `tools/terms/` and `tools/dec/` each keep the tool's script and
modules, its data files (and, for the one that reads comments, the Pygments wheel),
its tests, a README of its own and the `pyproject.toml` that packages it. The Claude
Code plugin's parts (its manifest, the skills, the rules and the hooks) belong to the
one `hitm` plugin and are laid out in `tools/` as Claude Code expects a plugin's
folder.

## Why
A plugin's skills, hooks and manifest are found where Claude Code looks in the
plugin's folder, which is now `tools/`. What a tool needs to be built, tested and
installed with pip stays in its own folder, so each can still be packaged on its own
for CI.
