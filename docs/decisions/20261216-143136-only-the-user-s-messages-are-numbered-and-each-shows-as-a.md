---
id: 20261216-143136
status: active
date: 2026-12-16
topic: conversation-panel
origin: session f4dc8cb2 #5
---
# Only the user's messages are numbered, and each shows as a band across the panel

Only the user's messages are numbered (M1, M2, …), in the order typed. Claude sees
the number as a `[M7]` prefix on the message, and cites its own reply as "the answer
to [[M7]]". A message's badge shows the number and cites the message; `[[M7]]` in any
text scrolls the panel to it. Slash commands go without a number. M numbers belong to
one session; a message in another session shows as "M7 in cdf890cd".

The user's messages show as a band of their own colour from the panel's left edge to
its right, as Claude Code shows them; the text stays in the reply column.

## Why
The user cites what they asked, and a reply is cited through the message it answers,
so one number per turn is enough. The prefix lets Claude read and cite the number
without a tool. The band makes the user's turns easy to find in a long conversation,
in the look Claude Code users know.

Written from DESIGN.md, where it was settled in commit 1d1c99f (the numbers) and
commit cbc359a (P64, the band).
