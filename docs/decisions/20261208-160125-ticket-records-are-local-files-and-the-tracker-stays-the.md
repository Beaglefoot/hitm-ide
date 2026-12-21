---
id: 20261208-160125
status: active
date: 2026-11-18
topic: tickets
---
# Ticket records are local files, and the tracker stays the source of truth

One Markdown file per ticket in `.claude/tickets/`, local and never committed (the
folder carries its own `.gitignore`). A record holds the tracker's fields (title,
status, type), a gist of one or two sentences from the summary model, the tracker's
links, and where the key was cited (session, entry, message number, a short quote).

## Why
The tracker stays the source of truth; a copy in git would go stale. Citations are
kept in the record, not left to the transcript index, because Claude Code deletes
transcripts.

## Amended 2026-12-16

origin: session f4dc8cb2 #43

**A ticket record keeps the tracker's own links, and each field its newest value with when and from where**

A ticket record keeps the tracker's own links: issue links, parent and subtasks
(linked pull requests once GitHub is read). Commits and ADRs that cite a key are looked
up live, not stored. Two keys in one message are not linked.

Each field keeps the newest value from any source, with when and via what; the card
says "status as of 14:02 via PLT-100". A fetched ticket's links are replaced by its
next fetch; a stub's link back is kept until the stub is fetched.

## Why
The tracker stays the source of truth, so the record keeps only
what the tracker says, and a key's mentions elsewhere can be found when needed. Two
keys in one message may have nothing to do with each other. A value learned from a
neighbour may be older than one fetched, so each field says where and when it came
from.

Written from DESIGN.md, where it was settled in session 610cfe1d (#8, #9, #13), and
built in commit b5622b1 (P45, P46, P59).
