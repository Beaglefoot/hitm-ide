---
id: 20261208-160138
status: active
date: 2026-11-20
topic: conversation-panel
---
# The composer stays a plain text box, with references drawn on a layer beneath

The composer stays a plain text box, drawn transparent over a layer that repeats its
text, every character in place, with the references shown; only the tints and
underlines show.

## Why
Up and Down, Tab, pasting and the caret work as before, and if the layer is ever off by
a little, a tint moves, never the text. Chips, as Cursor shows them, were turned down:
an editable rich-text box would mean redoing all of that.

## Amended 2026-12-16

origin: session f4dc8cb2 #15

**References show as references in the composer while typed, with cards only once sent**

On the layer beneath the composer, references show as references
while the message is typed, picked from the `@` list or typed by hand: a tint in the
link colour behind `[[D3]]`, `[[hover card]]`, `PLT-12`, and `@path` once the file or
folder is found. A reference to nothing gets the red wavy underline instead. Hover
cards and clicks come only once the message is sent. Term words are not found by
spelling there, so ordinary typing is not tinted.

## Why
The user sees before sending that a reference points at something, and a slip in it
shows at once. Cards and clicks would fight with typing and the caret in a plain text
box. Tinting every term word as it is typed would light up ordinary writing and pull
the eye.

Written from DESIGN.md, where it was settled in session 2c8b5e5c (#5), and built in
commit 0a2220d (P72).
