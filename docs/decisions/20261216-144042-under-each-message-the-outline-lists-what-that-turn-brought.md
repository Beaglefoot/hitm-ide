---
id: 20261216-144042
status: active
date: 2026-12-16
topic: outline
origin: session f4dc8cb2 #30
---
# Under each message the outline lists what that turn brought up first, and Cmd+Shift+O opens it as a quick pick

Under each message, the outline lists what that turn brought up for the first time in
the conversation: the decisions raised, the terms proposed and the tickets cited, and
the side discussions started on a passage of that turn (the message or a reply to it).
In a session written without the markup instructions, a decision is raised where a
reply first cites it plainly (`D3`, `dec 3`). The rows show the usual hover cards;
clicking one scrolls the panel to where it came up, and clicking a message scrolls to
the message. A side discussion's row scrolls to its passage too, and its card has
**Open**.

Cmd+Shift+O (Ctrl+Shift+O), Go to Symbol in Editor, opens the outline as a quick pick
while either panel is active, side discussions under their message; picking a row does
what clicking it does. Elsewhere the key works as before.

## Why
The outline says what each turn brought in, so later mentions would only repeat it.
Every row taking the user to where its item came up makes the outline a way through
the conversation, not only a summary of it. Cmd+Shift+O is the key VS Code users
already press for a file's outline.

Written from DESIGN.md, where it was settled in session 083d5934 (#3) and session
333d6736 (#2, #4), and built in commit 12f312d (P13) and commit 2c81606 (P71).
