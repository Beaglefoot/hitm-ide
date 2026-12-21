---
id: 20261221-091348
status: active
date: 2026-12-21
topic: architecture
origin: session 3f45737e #12
---
# places ships bundled with terms and dec, never as a plugin of its own

`places` ships together with `terms` and `dec` everywhere they ship: in the
extension's `dist/bin`, in the one Claude Code plugin that holds HITM's tools, and as
a dependency of `hitm-terms` when `terms` is installed with pip for CI. It is never a
plugin or an install of its own, and no Claude Code plugin depends on another.

## Why
`terms` cannot index without `places`, so an install that has one must have the
other. Claude Code plugins depending on one another would add a step a user could
miss and a mechanism to rely on, for tools that are released together anyway.
