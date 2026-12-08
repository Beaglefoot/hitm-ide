---
id: 20261208-160137
status: active
date: 2026-11-20
topic: conversation-panel
---
# The `/` list comes from a Claude Code process started only to ask for it

`/` as the first word of a message lists the skills and commands Claude Code offers in
the folder, with the panel's own `/dec` and `/terms` added if their skills are missing;
each row has the argument hint and the description. The list comes from a Claude Code
process started only to ask for it: no message is sent, hooks are off and no
transcript is saved. It is kept for a minute per folder and asked for again when a `/`
is typed.

## Why
So the list is there before the first message and costs no tokens, and new skills show
without reopening the panel.
