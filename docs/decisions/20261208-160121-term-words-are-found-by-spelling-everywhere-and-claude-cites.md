---
id: 20261208-160121
status: active
date: 2026-11-17
topic: references
---
# Term words are found by spelling everywhere, and Claude cites a term by its name

Term words are found by spelling everywhere: in Claude's replies as in the user's
messages and in documents. Claude may still cite a term (`[[T1]]`) where it names it
otherwise, and a cited term gets the same card. Hints at near matches stay in the
user's messages.

Claude cites a term by its name in the sentence (`[[hover card]]`), so the whole term
is the link. A number (`[[T1]]`) is shown as the term's name too, since the card shows
the number; after the name (`hover card [[T1]]`) it is dropped.

## Why
A word should look the same in the editor and in the panel. Citing by name makes the
term itself the link, and the number adds nothing the card does not show.
