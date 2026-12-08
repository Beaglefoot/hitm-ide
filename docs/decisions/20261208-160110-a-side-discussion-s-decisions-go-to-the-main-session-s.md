---
id: 20261208-160110
status: active
date: 2026-11-06
topic: side-discussions
---
# A side discussion's decisions go to the main session's ledger

A side discussion's decisions go to the main session's ledger. A hook rewrites
Claude's `dec` calls to `dec -s <main>`; `/dec` in the side panel runs against the main
ledger.

## Why
So there is one list of decisions for the work, not one per panel.
