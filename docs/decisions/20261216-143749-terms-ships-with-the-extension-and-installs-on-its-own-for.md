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
