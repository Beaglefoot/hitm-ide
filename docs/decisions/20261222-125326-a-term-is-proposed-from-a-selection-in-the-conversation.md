---
id: 20261222-125326
status: active
date: 2026-12-22
topic: terms
origin: session 01e08983-b8b7-44fc-9c60-e5d4b4a8fd22 message 2e851b08-596d-4d83-a400-1675904c493b
gist: "Go ahead"
---
# A term is proposed from a selection in the conversation panel only

Selecting a word or a short phrase, up to 6 words and 60 characters on one line, in any
message in a conversation panel, a side discussion or a session open read-only shows a
**Propose term** button beside **Discuss**, unless an entry already has it as a word.
It asks the idea in one sentence, then the term to recommend: the selected word, or
another typed one, which becomes a word of the entry too. It files the entry with
`terms propose` under the panel's session, so the entry's origin is that session's
newest message from the user. In the main panel and a side discussion, Claude is told
with the next message. The editor has no such command.

## Why
The panel is where two words for one idea are noticed, in Claude's replies, and the
selection already carries a button for Discuss. An editor command was weighed and left
out: in documents Claude and `terms seen` already file entries, and a second way in
would need its own rules for where the origin points. Passing each part as its own
argument keeps quotes and `$` intact, and a phrase longer than a few words is a
passage, for Discuss.
