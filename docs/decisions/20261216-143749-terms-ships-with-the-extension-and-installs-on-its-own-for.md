---
id: 20261216-143749
status: active
date: 2026-12-16
topic: terms
origin: session f4dc8cb2 #25
---
# `terms` ships with the extension and installs on its own for CI

`terms` ships with the extension, so every user of HITM has the tool, and is
installable on its own, so CI can run `terms check` without VS Code. It is not built
yet (P81).

## Why
The terms server, the index and the panel all rely on `terms`, and a separate install
is a step any user could miss. CI has no editor, and `terms check` is how a team keeps
retired words out of the repo (ADR 20261208-160115).

Written from DESIGN.md, where it was settled in commit 0234811 (P27).

## Amended 2026-12-17

origin: session ba018f58 #2

**The extension always runs the `terms` it ships, whatever else is installed**

The extension runs `terms` from `dist/bin`, the copy its build puts there, and never
a `terms` the user has installed elsewhere, such as the terms plugin's
`~/.local/bin/terms` link or one on PATH. `dec` is still found the old way until it
moves into `tools/` too.

## Why
The terms server and `terms` must read every file alike, or their counts disagree
(ADR 20261208-160115, amended). Only the copy built with the extension is known to match its
terms server; a plugin copy may be older or newer. Preferring the user's own copy
when present was the alternative, and it would let the two drift apart silently.

## Amended 2026-12-17

origin: session ba018f58 #4

**CI installs `terms` with pip from hitm-ide's git URL at a `terms-v` tag**

`terms` installs on its own, as CI needs it, with
`pip install "git+https://github.com/Beaglefoot/hitm-ide.git@terms-v<version>#subdirectory=tools/terms"`.
`tools/terms/pyproject.toml` packages the script as it is, with Pygments as a
dependency pinned to the wheel the extension and the plugin bundle. A release is a
version in `pyproject.toml` and the plugin's `plugin.json`, which must agree, tagged
`terms-v<version>`, so CI can pin the same version the extension ships.

## Why
A package installs with one line, puts `terms` on PATH, and pins by tag. A single-file
download does not work, as `terms` needs its data and Pygments beside it; taking it
out of the extension's package ties CI to extension releases; publishing to PyPI
would make private code public. `pip` rather than `pipx`, as CI images often lack
`pipx`. The `terms-` prefix keeps these tags apart from the extension's versions.
