---
id: 20261217-192328
status: active
date: 2026-12-17
topic: index
origin: session a65c4dff-4c09-40cb-924e-499ebc0a7e78 #5
---
# Every card about a term, a decision, an ADR or a ticket has Go to origin, and a command does it for the editor's cursor

Go to origin is a button on the cards of terms (and their retired words and near
matches), ledger decisions once decided, ADRs and tickets, in the panel, the sidebar,
the outline, the ticket graph and the editor's hover. A ticket's origin is the first
citation its record keeps. The command **HITM: Go to origin** does the same for what
is under the editor's cursor, with no keybinding. It opens the session at the message:
the main conversation in its panel, any other session read-only beside it. When the
transcript is not on this machine, a warning shows the gist instead.

## Why
Every card is drawn by the same code (ADR 20261208-160129), so the button is where the
item's other actions are, in every view. The command covers the editor without a
hover. A teammate's or cleaned-up transcript still leaves the gist to read.
