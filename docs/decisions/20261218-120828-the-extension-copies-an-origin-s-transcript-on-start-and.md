---
id: 20261218-120828
status: active
date: 2026-12-18
topic: index
origin: session 456e1088-9188-4e44-be16-d54bccc4977a message 60967335-d851-4d5c-a16e-520d5605c060
gist: "Once they're settled, I'd suggest promoting #1–#3 to ADRs, since they shape how the archive works beyond this session. → agree. Go ahead"
---
# The extension copies an origin's transcript on start and when an origin changes, and again while Claude Code's copy is newer

The extension copies the transcripts that origins name into the archive when it
starts, and again a moment after the term list, a ledger, a ticket record or an ADR
changes. A copy is made again while Claude Code's transcript is newer than it, so the
archive holds the whole session, not only the part up to the origin. A copy keeps its
original's file dates.

## Why
Copying at the moment an origin is recorded would need `terms`, `dec` and the ticket
fetch each to do it; watching the files that hold origins does it in one place, and
also catches origins made outside the editor or pulled from git. The session goes on
after its origin, and what came after is often the reasons; refreshing while the
original grows keeps that. The dates let the archived copy sort and age like the
original in Open session.
