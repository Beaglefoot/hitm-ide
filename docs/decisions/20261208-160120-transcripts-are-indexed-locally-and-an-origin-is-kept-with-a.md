---
id: 20261208-160120
status: replaced by 20261217-192308
date: 2026-11-06
topic: index
---
# Transcripts are indexed locally, and an origin is kept with a gist and an archived transcript

The indexer also reads the project's local transcripts
(`~/.claude/projects/<project>/*.jsonl`): the user's messages and Claude's replies, not
tool output. Results stay local; transcripts are never shared automatically.

A term or decision records its origin as session id + message id, filled in by
`terms propose`, `dec add` and HITM, plus a short gist quoted from the conversation.

HITM copies a transcript into a local archive once a term or decision names it as its
origin. Other transcripts are cleaned up as usual.

## Why
Transcripts are personal. The gist lets an origin stand alone for teammates without
the transcript. Claude Code deletes transcripts after `cleanupPeriodDays` (30 by
default), which would break an origin's link.
