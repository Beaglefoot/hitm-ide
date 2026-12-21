---
id: 20261221-084954
status: active
date: 2026-12-21
topic: index
origin: session 3f45737e #5
---
# A decision's and a ticket's card in the panel have Go to definition and Find references, as a term's has

A decision (`ADR id`, `[[adr:id]]`) and a ticket in the conversation panel, the
sidebar or the outline have Go to definition and Find references, as a term has:
buttons on the card, and F12 and Shift+F12 on a focused reference. The panel asks the
terms server, so the answers are those F12 and Shift+F12 give in a document: Go to
definition opens the ADR's file or the ticket's record, and the references show in
VS Code's peek, in files and in conversations.

## Why
A decision or a ticket is the same symbol in the panel as in a file, so it answers
the same keys with the same results, from the same server, as terms already do.
