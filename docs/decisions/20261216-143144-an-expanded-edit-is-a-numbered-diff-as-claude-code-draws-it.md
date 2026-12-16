---
id: 20261216-143144
status: active
date: 2026-12-16
topic: conversation-panel
origin: session f4dc8cb2 #13
---
# An expanded edit is a numbered diff as Claude Code draws it, and output shows whole in a box that scrolls

In a tool call's row (ADR 20261208-160136), an edit or a write expands to a diff, as in
Claude Code: changed lines on VS Code's diff colours, numbered as Claude Code numbers
them (a removed line by the old file, the rest by the new), with three unchanged lines
around each change and the code coloured in the file's language. A write that made a
file shows its content as code coloured by its language, labelled as a new file, not
as a block of added lines. The row keeps the file and adds the lines the call added
and removed (`+12 −3`). The result text, which only says the file was changed, is left
out unless the call failed.

Any other call's output shows whole, in a box that scrolls past about 20 lines, with
no "show more" step. Colour codes are taken out.

## Why
An edit is reviewed by what changed, and Claude Code's own patch numbers the lines as
the terminal does. A new file is all new, so a block of added lines would say nothing.
The counts on the row show the size of a change without expanding it. Expanding a row
already asks to see the call in full, so a "show more" step would be one more click;
the box keeps a long output from pushing the conversation away.

Written from DESIGN.md, where it was settled in session 246b0aca (#5) and session
d1f16d05 (#1–#3), and built in commit 7d8e4da (P55) and commit ea92ba9 (P73).
