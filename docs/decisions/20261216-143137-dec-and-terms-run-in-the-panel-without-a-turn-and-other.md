---
id: 20261216-143137
status: replaced by 20261222-161102
date: 2026-12-16
topic: conversation-panel
origin: session f4dc8cb2 #6
---
# `/dec` and `/terms` run in the panel without a turn, and other slash commands go to Claude as typed

`/dec` and `/terms` typed in the composer run in the panel: the command and its
output show in the conversation at once, cost no tokens, and Claude reads them with
the next message. Their `sync` and `scan` go to Claude with the skill's text, its
shell step already run. Any other slash command goes to Claude Code as typed, with no
message number, since Claude Code would not read it as a command otherwise. Answering
a decision or settling a term from a hover card sends the same line the user would
type.

## Why
Looking at the ledger or the term list, or answering a decision, should not spend a
turn or tokens, and Claude still sees what was done with the next message. `sync` and
`scan` need Claude's judgment, so they cannot run in the panel alone.

Written from DESIGN.md, where it was settled in commit 1d1c99f.
