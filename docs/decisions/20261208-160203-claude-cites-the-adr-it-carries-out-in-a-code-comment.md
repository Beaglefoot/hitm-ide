---
id: 20261208-160203
status: active
date: 2026-12-08
topic: decisions
---
# Claude cites the ADR it carries out in a code comment

Claude is told to cite the ADR it carries out in a comment just above the code that
carries it out (P90): `ADR id` and a short clause on what it requires there,
`// ADR 20261204-153000: the composer has the focus when the panel opens.` Once where
the code carries it out, not on every line near it; when Claude changes such code it
keeps the comment, its clause true to the code. Only ADRs: a ledger row belongs to one
session and has no file.

The `dec` plugin tells Claude this at session start (`adr-rule.md`), only in a checkout
with ADRs in `docs/decisions/`. It is not in HITM's markup prompt, which only the
panel's sessions get.

## Why
So the code says why it is like that. The clause keeps the comment readable where the
card is not shown (GitHub, a review, `grep`); the card still says whether the ADR
stands. The plugin, rather than the markup prompt, so terminal sessions get it as well
as the panel's, and projects without ADRs are not told about them.
