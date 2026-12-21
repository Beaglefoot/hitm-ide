---
id: 20261221-101910
status: active
date: 2026-12-21
topic: decisions
origin: session 3f45737e #19
---
# An ADR is amended in its file while its title holds, and replaced by a new one when it no longer does

A decision that changes an active ADR while leaving its title true is appended to
that ADR's file as an amendment: a section `## Amended <date>` with its origin (the
session and the message it was settled in), what changes, standing on its own, and
why. The text above it stays as written, so the file shows the decision as first
made and each change after it. `dec promote N --amends ID` writes it; the ADR keeps
its id and title, and the index does not change.

A change that makes the title false is a different decision: `--replaces ID` writes a
new ADR and sets the old one's status to `replaced by` the new id, adding front matter
to a file without it; an ADR already replaced is refused, and so is amending one. When
a new decision conflicts with an active ADR it neither amends nor replaces, Claude
says so instead of promoting it. A promoted row's answer and text cannot be changed,
nor the row reopened: `dec` refuses and says to promote a new decision that amends or
replaces the ADR.

## Why
Code and documents cite ADRs by id. An ADR edited into a different decision would
change what those citations mean, which is why the title must hold. But replacing an
ADR for every change of a detail left the code citing files marked replaced while what
they decide still stands, and grew the index every session reads by a line each time:
one session added fifteen ADRs, nine of them to change a detail. An amendment keeps
the citations pointing at the decision in force and the index as it was, and the
appended text keeps the history that replacing kept.
