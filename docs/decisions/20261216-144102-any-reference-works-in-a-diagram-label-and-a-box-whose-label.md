---
id: 20261216-144102
status: active
date: 2026-12-16
topic: diagrams
origin: session f4dc8cb2 #47
---
# Any reference works in a diagram label, and a box whose label is one reference shows its card anywhere on the box

Any `[[…]]` reference works in a diagram's label and resolves as it does in text; one
naming nothing is an error. `A[[Load]]`, right after a node id, is Mermaid's subroutine
box and is left alone.

A box whose whole label is one reference shows its card anywhere on the box, and a
click pins it; a reference among other words in a label shows its card on its words
only. A click elsewhere on a wide diagram still switches it between fitted and full
size.

## Why
A label is text, so it reads references as text does (ADR 20261208-160112). Mermaid
already gives `[[…]]` after a node id a meaning of its own. A box that is one
reference is that item, so the whole box answers; elsewhere a click keeps its job of
resizing the diagram.

Written from DESIGN.md, where it was settled in commit 0fd6ab4 (P48).
