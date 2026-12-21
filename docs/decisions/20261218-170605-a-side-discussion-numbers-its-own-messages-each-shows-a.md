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

## Amended 2026-12-21

origin: session a167aa57-629d-4ad9-ac63-b8de412dac9d #2

A side discussion's first message goes to Claude without a number: it is the
passage the user selected, then what the user typed, as before. The side
discussion's system prompt says that its first message is S1.M1 and that each one
after it comes as `[S1.M2] text`, so Claude can still cite every message. From the
second message on, Claude gets `[S1.M2] text` as decided above.

## Why
Claude needs the number only to cite the message, and the system prompt already
names the side discussion and can say that its first message is S1.M1; the second
message's `[S1.M2]` confirms the count. The transcript index already counts the
first message as S1.M1 by the side discussion's own order (ADR 20261218-170604), so
a prefix there would only have made the indexer strip it again. Putting
`[S1.M1]` after the passage was weighed and lost for that reason: it changed the
indexer and the first message's format for nothing Claude could not already tell.
