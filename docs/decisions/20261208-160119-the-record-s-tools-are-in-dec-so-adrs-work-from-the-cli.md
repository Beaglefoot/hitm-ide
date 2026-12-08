---
id: 20261208-160119
status: active
date: 2026-11-06
topic: decisions
---
# The record's tools are in `dec`, so ADRs work from the CLI

`dec promote` and `dec index` are in the `dec` tool; HITM adds the button, hover cards
and the sweep. `INDEX.md` is written by `dec index`; the editor runs it when what the
ADRs say changes (an id, file, title, topic or status), and the tool leaves a current
index alone. `dec index --check` writes nothing and fails when the index is out of
date. It reads the checkout it runs in, a worktree's own folder included.

## Why
So the record works from the CLI and for teammates without HITM.
