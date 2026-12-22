---
id: 20261218-170603
status: active
date: 2026-12-18
topic: index
origin: session 89bafd51 #9
---
# Searching conversations reads the transcripts as it searches, with no index of their text

Free-text search over conversations (P67) reads the transcripts Claude Code keeps for
the project when the user searches, and shows results as they are found. Nothing is
kept for it.

## Why
An index of the text would hold a copy of personal conversations, which the transcript
index does not keep. Reading costs little: Python reads every transcript on this
machine, 98 MB across 41 projects, in 0.4 s, and in the editor VS Code's own ripgrep
is faster. An index can be added if real use measures the wait.

## Amended 2026-12-22

origin: session af1eb505-5f07-451b-9ba6-362270fb879c message 9775109e-a527-437e-b300-b6508278c09c

**The search is `places search`, which the editor and Claude both run**

`places search TEXT` does the search: it reads the project's transcripts,
the user's messages and Claude's text, never tool calls or their output,
and prints each message that holds the text, in any case, as it finds it,
numbered as the index numbers it (M4, S1.M2 in a side discussion) with the
line that matched, the session changed last first. `--json` prints a line
per message. The editor's Search conversations runs it as the user types;
Claude can run it from the command line.

## Why
`places` already reads transcripts and numbers their messages for the
index, so the search numbers them the same way without a second copy of
that logic in the extension, and Claude gets the search too. Searching in
TypeScript would have started faster but kept the numbering in two places.
