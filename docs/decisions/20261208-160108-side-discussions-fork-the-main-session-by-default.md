---
id: 20261208-160108
status: active
date: 2026-11-06
topic: side-discussions
---
# Side discussions fork the main session by default

A setting (`hitm.sideDiscussion.context`) chooses `fork`, all of the main context at its
last finished reply, read from the prompt cache, or `handoff`: the passage, its reply
and a digest. Default `fork`. The passage is quoted first.

## Why
A fork knows everything the main discussion knows, and reading it from the prompt
cache keeps that cheap. `handoff` remains for a smaller context.
