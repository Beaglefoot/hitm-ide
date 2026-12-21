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

## Amended 2026-12-21

origin: session b006cca5-a476-4419-98c4-2f456f934e7c message 8da51442-23a8-4698-a1d4-8c68ad91c93e

**A ticket's places in conversations also include the Cited rows of its record whose transcript is gone, each shown by its quote**

Find references lists a ticket's places in conversations from the transcript index,
as it does a term's or an ADR's. A Cited row of the ticket's record whose session
Claude Code no longer keeps is listed too: its view says the transcript is gone and
shows the quote the record keeps, headed by the message's label marked as quoted
(`M3 (quoted)`). Opening such a place says there is no transcript for that session,
since there is no conversation to show.

## Why
The transcript index reads only the transcripts Claude Code still keeps, so a ticket
cited in an old conversation would lose that place. The record already keeps the
quote, so the place is shown by it rather than dropped.
