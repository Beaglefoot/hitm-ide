---
id: 20261216-144046
status: active
date: 2026-12-16
topic: decisions
origin: session f4dc8cb2 #33
---
# A decided card offers Promote to ADR and Change answer, and a promoted one links its ADR

A decided decision's card has **Promote to ADR** and **Change answer**; Change answer
puts the box, filled with the answer, in place of the answer's line. A promoted card
links its ADR, with its title, and has neither; before the page has read the file the
link is by id, and the extension finds the file by the id its name starts with, so the
outline's cards link it too. Claude suggests in a line which decided decisions shape
the project beyond the session, and never promotes one itself (ADR 20261208-160157).
From a side discussion, Promote to ADR runs in the main conversation, since a side
discussion never edits files; a session open read-only asks for Continue.

## Why
Promoting where the decision is shown spares typing its number. A promoted decision is
settled for good (ADR 20261208-160158), so its card offers no change, only the way to
its ADR. Writing the file needs a session that may edit, which a side discussion and a
read-only session are not.

Written from DESIGN.md, where it was settled in commit 6489fb2.
