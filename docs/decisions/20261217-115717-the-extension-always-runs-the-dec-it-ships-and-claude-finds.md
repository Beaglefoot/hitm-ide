---
id: 20261217-115717
status: active
date: 2026-12-17
topic: decisions
origin: session 28103115 #1
---
# The extension always runs the `dec` it ships, and Claude finds it on PATH with `terms`

The extension runs `dec` from `dist/bin`, the copy its build puts there beside `terms`,
and never a `dec` the user has installed elsewhere, such as the dec plugin's
`~/.local/bin/dec` link or one on PATH. That folder is first on PATH in the Claude
sessions the panel starts and in VS Code's integrated terminals, so Claude's own `dec`
calls there run the same copy. Nothing is written to the home folder, and a link the
dec plugin made stays as it is. Claude run in a terminal outside VS Code gets `dec`
from the plugin, as before, and the session rule that has Claude keep the ledger still
comes from the plugin: the extension ships the tool, not its hooks.

## Why
The extension reads the ledger files `dec` writes, asks `dec path` where they are, and
runs `dec index` and `dec promote`; a plugin copy of another version could write
another shape. This is the reasoning ADR 20261216-143749 (amended) gives for `terms`, and the
PATH follows ADR 20261217-102448 for the same reasons: it changes nothing on disk and
cannot conflict with the plugin's own link. Preferring the user's own copy when present
would let the two drift apart silently.
