---
id: 20261216-144047
status: active
date: 2026-12-16
topic: decisions
origin: session f4dc8cb2 #34
---
# An ADR's file is one document reference keyed by its id, cited as `[[adr:id]]` or `ADR id`

A file in `docs/decisions/` is read whole into one document reference keyed by its id:
the id from the front matter, else from the start of the file name; the first
top-level heading as its title (else the slug); the paragraph under it; and the front
matter's status, date and topic. Its headings stay heading references. A file with no
id, `INDEX.md`, and files in subfolders are not ADRs.

`[[adr:id]]` reads as the ADR's title, as a heading reads as its text, and is red when
no file has the id. `ADR id` is linked as written, only where the file exists and in
capitals, as plain items are. In inline code it is a mention. An ADR's card shows its
id, status (replaced in the colour of an item to do), topic, title, date, opening
paragraph, and the ADR that replaced it, a click opening that one. Completion offers
ADRs by title or id and inserts `[[adr:id]]`. The extension starts by itself in a
workspace with files in `docs/decisions/`.

## Why
An ADR is one item, so it is one reference, whatever headings it has inside. `ADR id`
is the form that reads without HITM, on GitHub and in `git log`; `[[adr:id]]` is for
where the title should show instead of the id. The extension starting by itself means
a project with ADRs gets their cards without opening the panel first.

Written from DESIGN.md, where it was settled in commit e8a3edb (ADRs as document
references) and commit ea30390 (the extension starting by itself).
