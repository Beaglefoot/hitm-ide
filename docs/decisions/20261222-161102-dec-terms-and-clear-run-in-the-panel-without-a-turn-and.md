---
id: 20261222-161102
status: active
date: 2026-12-22
topic: conversation-panel
origin: session e8226302-c263-4be0-b155-cf853db45164 message 3357f506-a3d2-4bb7-acc6-2adbd3fe33a9
gist: "It seems like `/clear` command is not working in this extension and there is no way to start new conversation. Can add both?"
---
# `/dec`, `/terms` and `/clear` run in the panel without a turn, and other slash commands go to Claude Code as typed

`/dec` and `/terms` typed in the composer run in the panel: the command and its
output show in the conversation at once, cost no tokens, and Claude reads them with
the next message. Their `sync` and `scan` go to Claude with the skill's text, its
shell step already run. `/clear`, and Claude Code's other names for it, `/reset`
and `/new`, start a new conversation, as **New conversation** does: the one it
replaces is kept for Open session, and the new one has its own session, message
numbers and ledger. A **+** in the conversation panel's title bar does the same. In
a side discussion `/clear` is refused with a line saying it belongs to the main
conversation. Any other slash command goes to Claude Code as typed, with no message
number, since Claude Code would not read it as a command otherwise, and its answer
shows as a reply. Answering a decision or settling a term from a hover card sends
the same line the user would type.

## Why
Looking at the ledger or the term list, or answering a decision, should not spend a
turn or tokens, and Claude still sees what was done with the next message. `sync` and
`scan` need Claude's judgment, so they cannot run in the panel alone. Sent to Claude
Code, `/clear` cleared only Claude's context: the panel kept its messages, their
numbers and the ledger, so the user saw nothing happen and had no way to start over
from the panel. In a side discussion it would leave the side discussion's messages
in the same way.
