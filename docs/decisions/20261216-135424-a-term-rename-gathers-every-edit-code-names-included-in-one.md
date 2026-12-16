---
id: 20261216-135424
status: active
date: 2026-12-16
topic: terms
origin: session f58b8423 #5
---
# A term rename gathers every edit, code names included, in one Refactor Preview

A term rename (P28) computes all of its edits on the files as they are, then applies
them together from one Refactor Preview: the places in Markdown, code comments and
the glossary, the diagram labels, and every code name that holds the term, each
renamed through its language's own rename. Code names are not renamed one at a time
after the text.

## Why
One preview shows the whole change before anything is written, and each edit can be
unticked there. Applied together, the rename is one step to undo. Renaming code names
one by one after the text would change files under each later rename, show the
changes piecemeal, and leave a half-renamed project when one of them fails.
