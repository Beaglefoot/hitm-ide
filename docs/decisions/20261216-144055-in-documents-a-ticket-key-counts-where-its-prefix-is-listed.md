---
id: 20261216-144055
status: active
date: 2026-12-16
topic: index
origin: session f4dc8cb2 #41
---
# In documents a ticket key counts where its prefix is listed or it has a record, and its card's buttons work without the panel

Some of the panel's references are left out of documents: a bare `#12`, which only
the host could confirm, and the session's own references (`D3`, `M7`, `S2`), which
mean nothing in a file.

A ticket key counts in a document when `hitm.ticketPrefixes` lists its prefix or the
panel has a record of it, so `COVID-19` in prose is not a ticket. Its card is the
record's, with the panel's buttons: Fetch (Fetch again) with its cost, List children
for an epic, Show graph when it has links. They run in the window as the panel's do,
and work without the panel open. A hover cannot be drawn again while it is shown, so a
notification says what is being done ("Fetching PLT-123…") while it runs, the status
bar says when it is done, and the result shows on the next hover.

## Why
A document outlives the session and is read by people without it, so session numbers
and unconfirmed forms would be noise or errors there. Anything shaped like a key is
not a ticket; a listed prefix or a record is the evidence that it is one.

Written from DESIGN.md, where it was settled in session e13c3685 (#1), and built in
commit 29a6b66.
