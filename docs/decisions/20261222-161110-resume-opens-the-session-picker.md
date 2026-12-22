---
id: 20261222-161110
status: active
date: 2026-12-22
topic: conversation-panel
origin: session e8226302-c263-4be0-b155-cf853db45164 message f5be6382-5451-4e5e-9874-de3c8ad1d3d5
gist: "`/usage` showed a report I agree with your proposals"
---
# `/resume` opens the session picker

`/resume`, typed in the main conversation or a side discussion, opens **Open
session**, HITM's own session picker, instead of going to Claude Code.

## Why
Claude Code does not offer `/resume` through the Agent SDK, and running it in a
terminal would resume the panel's own session in a second process. The picker
already lists the project's sessions, and Continue makes one the main conversation.
