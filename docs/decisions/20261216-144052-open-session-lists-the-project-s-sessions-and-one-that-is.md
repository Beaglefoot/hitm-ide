---
id: 20261216-144052
status: active
date: 2026-12-16
topic: index
origin: session f4dc8cb2 #38
---
# Open session lists the project's sessions, and one that is not the main conversation opens read-only beside it

**Open session** lists the project's sessions, from the panel and the CLI, newest
first, without side discussions. Opening one at a message is a single internal entry
point that the session link, Go to origin and conversation search all use.

A session that is not the main conversation opens read-only in its own panel beside
the main one: the panel's history when it kept one, otherwise the transcript (the
user's messages numbered as typed, Claude's replies, a line per tool call).
**Continue this session** makes it the main conversation (ADR 20261208-160139), and
the conversation it replaces is kept for the picker, as one New conversation replaces
is.

## Why
A CLI session is as much the user's work as one from the panel, so both are listed. A
session opened to look something up should not take the place of the conversation in
progress, so it opens beside it and changes nothing until continued. One entry point
keeps every way into a session behaving alike.

Written from DESIGN.md, where it was settled in commit 2968240 (P14, P70).
