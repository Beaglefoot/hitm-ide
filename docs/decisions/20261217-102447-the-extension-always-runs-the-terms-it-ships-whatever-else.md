---
id: 20261217-102447
status: active
date: 2026-12-17
topic: terms
origin: session ba018f58 #2
---
# The extension always runs the `terms` it ships, whatever else is installed

The extension runs `terms` from `dist/bin`, the copy its build puts there, and never
a `terms` the user has installed elsewhere, such as the terms plugin's
`~/.local/bin/terms` link or one on PATH. `dec` is still found the old way until it
moves into `tools/` too.

## Why
The terms server and `terms` must read every file alike, or their counts disagree
(ADR 20261216-143742). Only the copy built with the extension is known to match its
terms server; a plugin copy may be older or newer. Preferring the user's own copy
when present was the alternative, and it would let the two drift apart silently.
