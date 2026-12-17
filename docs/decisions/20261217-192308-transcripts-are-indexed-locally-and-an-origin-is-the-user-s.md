---
id: 20261217-192308
status: active
date: 2026-12-17
topic: index
origin: session a65c4dff-4c09-40cb-924e-499ebc0a7e78 #1
---
# Transcripts are indexed locally, and an origin is the user's message a term was proposed or a decision settled in

The indexer also reads the project's local transcripts
(`~/.claude/projects/<project>/*.jsonl`): the user's messages and Claude's replies, not
tool output. Results stay local; transcripts are never shared automatically.

A term or decision records its origin as the session id and the id of the newest user
message in that session's transcript when `terms propose` runs for the term, or when
`dec N` settles the decision (`dec add -a`, for one added already settled). Messages
that are not the user's own (tool results, reminders, task notifications, compaction
summaries) are skipped; a slash command counts as the user typed it, such as
`/dec 1 agree`. A short gist quoted from the conversation goes with it.

HITM copies a transcript into a local archive once a term or decision names it as its
origin. Other transcripts are cleaned up as usual.

## Why
Where the user settled a decision is where its reasons are; `dec add` runs when
Claude asks, before the user has said anything. The newest user message is what the
tools can find on their own, from the session's id and its transcript, without Claude
passing anything. Transcripts are personal. The gist lets an origin stand alone for
teammates without the transcript. Claude Code deletes transcripts after
`cleanupPeriodDays` (30 by default), which would break an origin's link.
