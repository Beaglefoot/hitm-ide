---
id: 20261221-084952
status: active
date: 2026-12-21
topic: index
origin: session 3f45737e #3
---
# A place in a conversation shows in the peek as a read-only view of its transcript, and opening it shows the panel at that message

Find references lists a term's, a decision's or a ticket's places in conversations
beside those in files. A place in a conversation is not a file, so the terms server
returns a location in a read-only text view of the transcript: one block per message,
each headed as `terms where` labels a place (`M7 (you)`, `S1.M2 (Claude)`). The peek
shows the block around the place. Opening the place, from the peek or the references
list, shows the conversation panel at that message, as Go to origin does, not the
text view.

The view is served by VS Code's client through a content provider, so places in
conversations are listed in VS Code only; another editor gets the places in files.

## Why
An LSP location needs a document to point into, and the peek needs text to show. A
text view of the transcript gives both without a second way of listing references,
while the panel stays where a conversation is read: the view is only what the peek
shows. The labels are the ones the user sees on the panel's badges and in
`terms where`, so a place reads the same everywhere.
