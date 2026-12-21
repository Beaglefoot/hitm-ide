---
id: 20261208-160158
status: replaced by 20261221-101910
date: 2026-12-04
topic: decisions
---
# An ADR is replaced by a new one, never rewritten

A decision is never edited into a different one. `--replaces ID` writes the new ADR and
sets the old one's status to `replaced by` the new id, adding front matter to a file
without it; an ADR already replaced is refused. When a new decision conflicts with an
active ADR it does not replace, Claude says so instead of promoting it. A promoted
row's answer and text cannot be changed, nor the row reopened: `dec` refuses and says
to promote a new decision that replaces the ADR.

## Why
Code and documents cite ADRs by id; an ADR edited into another decision would change
what those citations mean. Replacing keeps the history and says what stands.
