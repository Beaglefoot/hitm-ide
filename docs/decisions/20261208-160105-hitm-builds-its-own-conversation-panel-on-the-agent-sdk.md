---
id: 20261208-160105
status: active
date: 2026-11-06
topic: architecture
---
# HITM builds its own conversation panel on the Agent SDK

The panel talks to Claude through the Agent SDK, loading the user's, project's and
local settings, so `CLAUDE.md`, hooks, skills, `dec` and `terms` work as in the CLI.

## Why
Claude Code's own panel cannot be extended, so the chat UI has to be HITM's.
Loading the user's settings keeps the panel's sessions the same as the CLI's.
