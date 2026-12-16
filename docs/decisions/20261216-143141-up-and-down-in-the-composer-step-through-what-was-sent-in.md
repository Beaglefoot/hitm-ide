---
id: 20261216-143141
status: active
date: 2026-12-16
topic: conversation-panel
origin: session f4dc8cb2 #10
---
# Up and Down in the composer step through what was sent in this panel, like a shell

Up and Down in the composer step through what the user sent in this panel, like a
shell: messages and slash commands, a repeat in a row kept once. Up works only with the
caret on the first line and Down only on the last, so the keys still move within a
message of several lines. What was typed before the first Up comes back after Down
past the newest; typing in a recalled message makes it the new draft.

## Why
Sending the last message again, or a corrected one, is common, and shells and Claude
Code have taught the keys. Slash commands are repeated as often as messages. The caret
rule keeps the keys' ordinary use in a long draft, and a stray Up never loses a draft.

Written from DESIGN.md, where it was settled in commit a07d8cb (P57). Session 74d627ce
#1 asked whether slash commands belong in the list and recommended keeping them; it
was built that way.
