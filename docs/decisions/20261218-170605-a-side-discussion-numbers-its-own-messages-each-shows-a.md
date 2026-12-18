---
id: 20261218-170605
status: active
date: 2026-12-18
topic: side-discussions
origin: session 89bafd51 #11
---
# A side discussion numbers its own messages: each shows a badge S1.M1, and Claude gets it as [S1.M1]

In a side discussion, each of the user's messages is numbered from 1 within it, and
shows a badge with the side discussion's name: **S1.M1**, **S1.M2**, never a bare
**M1**. Claude gets the message as `[S1.M1] text`, as the main conversation sends
`[M7] text`, so it can cite it. The main conversation keeps its own M numbers.

## Why
A side discussion's messages had no number, so they could not be cited or found, and
an index could only give a number the user could not see. A bare M1 would read as the
main conversation's M1; the S prefix keeps it apart in every panel, as `[[S1]]`
already names the side discussion.
