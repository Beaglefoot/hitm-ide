---
id: 20261216-143743
status: active
date: 2026-12-16
topic: terms
origin: session f4dc8cb2 #20
---
# A term's code names come from the language servers' workspace symbols, listed apart from its places

Code names in the code itself, outside comments, come from the language servers:
VS Code's client asks each for its workspace symbols with a term's words, each run
together (`hovercard`) and joined by `_` (`hover_card`), and keeps the declarations
whose names hold one, split as in comments (exact matches and inflections, never
typos), a one-word name (`Diagram`) too. Only declarations in the project's own files
count, as the index takes them (ADR 20261209-152621). They are listed apart from the
places, never in the count `terms where` gives, and get no diagnostics.

A term's card has a **Code names** line after the count: the first five, each in its
word's colour (a name with a retired word in amber, and those first) and a link to its
declaration, then `and N more`. The panel's cards (conversation, side discussion,
sidebar and outline) show the same line. The editor's hover waits for the language
servers 400 ms and shows what came in time; the answer is kept for each term until a
file changes on disk, by the editor or not (Claude, git, a build), so the next hover
has it. The panel's cards ask when they show and are drawn again when the answer
comes. Find references (Shift+F12, and the card's button) lists them after the places,
in the same peek, grouped by file as VS Code groups every reference, each at the name
in its declaration. A name's own uses are the language's Shift+F12 on it.

## Why
Only a language's server knows its names, so HITM asks the servers rather than parse
code. Only VS Code's client can ask, and a server's answer depends on what it has
loaded, so the names cannot go into a count that must match `terms where`. A hover
cannot be drawn again once shown, hence the short wait and the cache. Diagnostics on
names would crowd the language's own hover.

Written from DESIGN.md, where it was settled in session 4bc3f1d6 (#4) and session
92549658 (#1–#4), and built in commit bb97144 (P93).
