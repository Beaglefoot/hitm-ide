---
id: 20261208-160112
status: active
date: 2026-11-06
topic: diagrams
---
# Diagrams are Mermaid text, with boxes citing terms as `[[term]]`

Diagrams are Mermaid text with boxes bound to terms: a bound box gets the term's hover
card. A box names its term with `[[hover card]]` in its label, as replies cite terms,
so a box is bound only where Claude means the term. It is drawn as the name; `[[T1]]`
works in the panel too, but shared files use the name, as T numbers stay local.

Renaming a term updates diagrams through the rename itself (P28): the label is plain
text, so the rename needs nothing diagram-specific.

## Why
Text, because Claude edits it cheaply; Mermaid, because it is built in and GitHub
shows it. D2 can be added later if large architecture diagrams become common. On
GitHub the brackets show; that is the price of one form everywhere, and of a rename
being a plain text edit.

## Amended 2026-12-16

origin: session f4dc8cb2 #47

**Any reference works in a diagram label, and a box whose label is one reference shows its card anywhere on the box**

Any `[[…]]` reference works in a diagram's label and resolves as it does in text; one
naming nothing is an error. `A[[Load]]`, right after a node id, is Mermaid's subroutine
box and is left alone.

A box whose whole label is one reference shows its card anywhere on the box, and a
click pins it; a reference among other words in a label shows its card on its words
only. A click elsewhere on a wide diagram still switches it between fitted and full
size.

## Why
A label is text, so it reads references as text does. Mermaid
already gives `[[…]]` after a node id a meaning of its own. A box that is one
reference is that item, so the whole box answers; elsewhere a click keeps its job of
resizing the diagram.

Written from DESIGN.md, where it was settled in commit 0fd6ab4 (P48).
