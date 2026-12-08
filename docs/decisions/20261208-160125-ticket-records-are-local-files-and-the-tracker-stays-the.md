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
