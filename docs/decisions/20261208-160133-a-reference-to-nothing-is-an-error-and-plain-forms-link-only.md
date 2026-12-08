---
id: 20261208-160133
status: active
date: 2026-11-20
topic: references
---
# A reference to nothing is an error, and plain forms link only where the item exists

A reference to an item that does not exist is an error, underlined in red like other
errors: `[[M9]]` before message 9, `[[D42]]` or `[[T42]]` with no such entry, `[[S5]]`
with no such side discussion, `[[name]]` naming no term, and a ticket the tracker says
does not exist. It is fixed in place when the item appears, earlier mentions included,
without drawing the conversation again. This holds in a side discussion's panel too:
it is sent the session's side discussions, so `[[S5]]` there is red until S5 is
opened.

A session written without the markup instructions, such as one run in the CLI, has no
citations, so its messages and replies are read as the user's messages are: terms by
spelling, and the plain forms the CLI writes (`dec 3`, `/dec 3`, `D3`, `T6`) as
references, only where that decision or term exists.

## Why
A citation is a claim that the item exists, so a broken one should show as a broken
link does in code. A plain `D7` in text written without the markup may mean anything,
so it is linked only where the item exists and is never shown as an error.
