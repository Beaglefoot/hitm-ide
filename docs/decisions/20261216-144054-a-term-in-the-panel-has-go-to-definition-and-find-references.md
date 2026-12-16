---
id: 20261216-144054
status: active
date: 2026-12-16
topic: index
origin: session f4dc8cb2 #40
---
# A term in the panel has Go to definition and Find references, with the answers it has in a document

A term in the conversation panel, the sidebar or the outline has Go to definition and
Find references, as its words have in a document: buttons on its card (a retired
word's and a near match's too, for the entry they point to), and F12 and Shift+F12 on
a focused term. A near match in a document answers F12 and Shift+F12 the same way,
with the entry its hint names; its hover stays the hint. Clicking a term still pins
its card. The panel asks the terms server for the entry by its number, so the answers
are those F12 and Shift+F12 give in a document: the definition opens in the editor,
and the references show in VS Code's peek at the definition, the definition among
them. They cover the project's files; places in conversations come with the
transcript index (P39, P40).

## Why
A term is the same symbol in the panel as in a file, so it answers the same keys with
the same results, from the same server. The peek needs a place in a file to open at,
and the definition is the one place every term has.

Written from DESIGN.md, where it was settled in session d261cf19 (#8), and built in
commit 35de34d (P84).
