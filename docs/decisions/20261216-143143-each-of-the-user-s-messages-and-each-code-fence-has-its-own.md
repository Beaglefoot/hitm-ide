---
id: 20261216-143143
status: active
date: 2026-12-16
topic: conversation-panel
origin: session f4dc8cb2 #12
---
# Each of the user's messages and each code fence has its own copy button, in every panel

Besides the copy buttons under a reply (ADR 20261208-160141), each of the user's
messages has a copy button beside its badge, which copies it as typed, without the
`[M7]` prefix or what it carried from side discussions. Each code fence has a copy
button in its top-right corner, outside the part that scrolls sideways, which copies
only the code, without the fence lines; the command in an expanded tool row is a fence
too, so it has one. Side discussions and sessions open read-only have the same
buttons, and so do replies in a merged side discussion.

## Why
A message is copied to send it again or elsewhere, so it is copied as the user typed
it, not as Claude received it. A command or a snippet is copied to run or paste, where
the fence lines would get in the way, and the button stays in view when the code
scrolls sideways. Copying is reading, which every panel allows.

Written from DESIGN.md, where it was settled in session ec5bcddb (#1–#3) and session
b933275a (#2), and built in commit b7d73b1 (P66).
