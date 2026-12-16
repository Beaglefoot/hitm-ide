---
id: 20261216-143745
status: active
date: 2026-12-16
topic: terms
origin: session f4dc8cb2 #22
---
# A term rename starts the language extensions it needs, and changes the term list only once applied

A language's code names are found only while its extension runs, which VS Code starts
once one of its files is open in an editor, so a term rename first opens one of the
project's files of each kind and starts the extensions that wait for them. In
Restricted Mode some (TypeScript's among them) do not run at all, and the rename says
their code names are left. A name is renamed as the language takes it, without the
signature or owner its symbol may show (`renderHoverCards()`); a name the language
cannot rename is named in a message.

Once the edits are applied, `terms rename N TERM` makes the new term the entry's and
the old one a retired word (ADR 20261216-135417), so a place the rename left is
flagged. It writes the new term into ideas and into the words around not-here marks,
as the files now read, and moves the glossary sync's base, so the next glossary sync
expects the glossary renamed and only adds the old term to its retired words. The term
index waits until then. Only VS Code's client renames code names and the term list, so
the terms server offers rename only to a client that says it does; another editor gets
none until P52.

## Why
Without its extension running, a language's code names would be left without a word.
Changing the list only once the edits are applied keeps it from naming a term the
files do not use when the preview is cancelled. A glossary sync between the files and
the list would take the renamed glossary entry for a new term, hence the moved base
and the waiting index. A rename offered where it cannot finish would leave the files
and the list apart.

Written from DESIGN.md, where it was settled in commit c015f65 (P28).
