---
id: 20261221-091349
status: replaced by 20261221-162050
date: 2026-12-21
topic: architecture
origin: session 3f45737e #14
---
# HITM's tools are developed in hitm-ide, side by side under tools/, and installed as one hitm plugin

The tools HITM is built on (`places`, `terms`, `dec`) live in this repository, side
by side under `tools/`, one folder each, and are developed, tested and released here;
changes are not made anywhere else first. The repository's
`.claude-plugin/marketplace.json` lists one plugin, `hitm`, whose folder is `tools/`:
it holds all three tools, with their skills, rules and hooks merged into it.
Teammates who installed the `terms` and `dec` plugins apart switch to it once.

## Why
The extension ships the tools and the terms server must read files as `terms` does
(ADR 20261208-160115, amended), so they are tested and released together. A Claude Code plugin
installs from one folder, and `terms` needs `places`; one plugin over `tools/` gets
every tool to an install with nothing copied. Keeping a plugin per tool would need a
generated copy of `places` inside `tools/terms/`, kept up to date by the build.
