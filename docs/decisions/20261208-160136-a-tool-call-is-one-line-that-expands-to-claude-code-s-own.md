---
id: 20261208-160136
status: active
date: 2026-11-20
topic: conversation-panel
---
# A tool call is one line that expands to Claude Code's own record of it

A tool call shows as one line, the command's first line (or the file, the pattern),
and expands to the whole call when clicked. A Bash call shows Claude's description of
it, the command coloured as shell, and its output; an edit or a write what it changes;
any other tool its input as plain text, a field a line, and what it returned. A call
that returned an error has its row in red, so a failure shows without expanding.

An edit's diff is Claude Code's own patch, which the result of an edit or a write
carries. When there is none (the call failed, is waiting for permission, or its result
is gone) the panel works one out from the input, the old string against the new, with
no line numbers and no counts on the row. The Agent SDK leaves the patch out of a
transcript it reads back, so the extension reads it from the transcript file. Opening
an edit in VS Code's diff editor is left out for now.

The output shows once the call has finished, not as it is printed. A row expanded
while its command runs says so, and fills in when it ends. A background command shows
what Claude Code said on starting it, and says it runs in the background.

The panel's history keeps only the one line, whether the call failed and an edit's
counts. The rest is read when a row is expanded: from the running session, which keeps
its last 200 calls in full, else from Claude Code's transcript of the session (a side
discussion's own, for its calls). A transcript Claude Code has cleaned up leaves the
row with its one line.

## Why
A tool call is for review, not for reading by default. Output shows when finished for
the reason replies show a paragraph at a time. Keeping one line in history keeps it
small, and sessions opened read-only, CLI ones included, expand the same way. The diff
editor is left out because the old file's content is not always in the result; add it
if the inline diff falls short.

## Amended 2026-12-16

origin: session f4dc8cb2 #13

**An expanded edit is a numbered diff as Claude Code draws it, and output shows whole in a box that scrolls**

In a tool call's row, an edit or a write expands to a diff, as in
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
