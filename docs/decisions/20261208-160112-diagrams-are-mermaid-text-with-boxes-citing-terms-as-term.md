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
