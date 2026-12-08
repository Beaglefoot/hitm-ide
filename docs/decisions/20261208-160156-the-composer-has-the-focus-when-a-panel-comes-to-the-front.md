---
id: 20261208-160156
status: active
date: 2026-12-04
topic: conversation-panel
---
# The composer has the focus when a panel comes to the front

The composer takes the focus whenever a conversation panel or a side discussion comes
to the front (opened, revealed, its tab picked), with the caret at the end of any
draft. It does so too when a conversation starts in a panel already in front (New
conversation, a session continued from the picker), and when a panel or side
discussion is created. Not for a panel brought back after a restart, nor when a click
inside the panel brought it to the front, nor in a session open read-only, which has
no composer.

A command run from the command palette or a picker reveals the panel again 150 ms
later. The page takes the focus itself rather than wait for VS Code to pass it on; a
page created without the focus takes it when it arrives, within two seconds.

## Why
Bringing a conversation to the front is a sign the user is about to type in it. A
click inside the panel selects text or opens a card, and keeps the focus where it
landed. Closing, the palette hands the focus back to the file or Output panel that had
it, and VS Code then drops the webview's, hence the second reveal; VS Code's webview
host skips passing the focus on when it still holds the page as its last focus, hence
the page taking it itself.
