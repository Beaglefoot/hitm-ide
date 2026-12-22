---
id: 20261208-160202
status: active
date: 2026-12-07
topic: decisions
---
# No CodeLens over code that cites an ADR, nor from git blame

No CodeLens over code that cites a decision, and no lens from git blame over lines
whose last commit cites a decision (P88, dropped). A lens earns its place where it says
what the line does not: an ADR's places in code (P40).

## Why
A lens over a citation would repeat what the coloured citation and its card already
say. Most code is written by Claude, which can cite the decision in a comment where the
code carries it out; that citation reaches every reader and tool, and gets its card and
colour (P89), where a commit message is seen only by those who blame the line, and is
lost when a later commit touches it.

## Amended 2026-12-22

origin: session b0b4d49d-aadd-4dbf-a463-6c8a9bf944a1 message 1f6a729e-cffb-475a-8f96-152db5a03b85

No comment threads on lines for decisions either (P37, dropped). A decision
still open is a row of the session's ledger, answered from its card; a settled
one is an ADR, cited in a comment at the code it shapes.

## Why
Threads would keep the open-or-resolved state the ledger already keeps, in a
second place. Anchored to lines, they would need a store of their own: kept
locally they never reach the team, and kept in git they are a new format whose
anchors drift as the code is edited, where a code comment moves with its line
and every reader and tool sees it. A still-open decision shown at its line is
the one thing lost, and a ledger row can name its `file:line`.
