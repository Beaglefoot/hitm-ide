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
