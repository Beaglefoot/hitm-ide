---
id: 20261216-143138
status: active
date: 2026-12-16
topic: conversation-panel
origin: session f4dc8cb2 #7
---
# A hover card waits 500 ms on text and 750 ms on a list row, and stays while the pointer or typing holds it

A hover card shows once the pointer rests on a reference for 500 ms, or on a sidebar
or outline row for 750 ms; the keyboard shows it at once. It stays open while the
pointer is over it, and typing in it pins it. A click anywhere else, or leaving the
page, lets go of a pinned card, unless it holds an answer typed and not yet sent. A
card closes when what is under it scrolls, in the conversation panel, the sidebar and
the outline alike, unless something is being typed in it or the scroll is inside the
card.

## Why
VS Code's own 300 ms, which the panel first used, opened cards while the pointer was
only passing. Rows wait longer, since the pointer crosses them more often on its way.
A card holding a typed answer must not vanish on a stray click, and a card left behind
by a row that scrolled away points at nothing.

Written from DESIGN.md, where it was settled in commit 7ba9898 (P9, pinning), commit
95bdb33 (the waits) and commit 2e53c22 (closing on scroll).
