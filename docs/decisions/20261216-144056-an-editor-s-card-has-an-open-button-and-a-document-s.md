---
id: 20261216-144056
status: active
date: 2026-12-16
topic: index
origin: session f4dc8cb2 #42
---
# An editor's card has an Open button, and a document's references resolve against its workspace folder, else its project

In the editor, a card has an **Open** button where the panel says "Click to open",
since a click in the editor places the cursor; the file is named once, in the card's
head. A ticket's card has no Open: VS Code's own line for the ticket's link opens it.
A missing reference's card says where it was looked for; it is not a diagnostic.

References in a document resolve against its workspace folder, else its term list's
project, else its git repository. A file in none of them has no reference cards, since
reading the folder it sits in could mean the whole home folder.

## Why
The editor keeps a click for the cursor, so opening needs a button. A missing
reference in a document may be meant (a plan not written yet), so it is shown, not
flagged. A file outside any project has no safe folder to read references from.

Written from DESIGN.md, where it was settled in commit 29a6b66.
