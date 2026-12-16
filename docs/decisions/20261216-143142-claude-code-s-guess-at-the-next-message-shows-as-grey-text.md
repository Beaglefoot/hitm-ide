---
id: 20261216-143142
status: active
date: 2026-12-16
topic: conversation-panel
origin: session f4dc8cb2 #11
---
# Claude Code's guess at the next message shows as grey text in the empty composer, taken with Tab

After a turn, Claude Code's guess at the next message (the Agent SDK's prompt
suggestions) shows as grey text in the empty composer, with "(Tab to use)". Tab puts
it in the box to edit; typing, sending or a new turn drops it. Enter on the empty
composer never sends it. Side discussions get them too, each from its own session.
Claude Code decides when to offer one (not on the first turn, not in plan mode), and
its `promptSuggestionEnabled` setting turns them off; the panel has no setting of its
own.

## Why
The help Claude Code gives in the terminal, where the user is about to type. Taken
with Tab into the box, never sent by Enter, a guess is never sent unread. One setting,
Claude Code's, keeps the panel and the CLI in step.

Written from DESIGN.md, where it was settled in session 9b4f8e10 (#1, #2), and built
in commit 591145c (P58).
