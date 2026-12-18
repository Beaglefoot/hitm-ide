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
