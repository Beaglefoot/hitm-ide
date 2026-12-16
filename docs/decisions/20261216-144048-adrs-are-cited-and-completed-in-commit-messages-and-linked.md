---
id: 20261216-144048
status: active
date: 2026-12-16
topic: decisions
origin: session f4dc8cb2 #35
---
# ADRs are cited and completed in commit messages, and linked in the terminal

In commit messages, Source Control's commit message box and `COMMIT_EDITMSG` get the
cards. Typing `ADR` in either offers the project's ADRs by id or title, active ones
first, and inserts `ADR id`, the form GitHub and `git log` read. In the terminal, `ADR
id` is a link to its file where it exists, in the project of the folder the shell is
in. Commit messages shown by blame or the Timeline are out of reach.

## Why
A commit is where code meets the decision it carries out, and `ADR id` is the form
that reads there without HITM. The terminal is where `git log` shows those messages
again. Blame and the Timeline draw their own text, which an extension cannot reach.

Written from DESIGN.md, where it was settled in commit ea30390.
