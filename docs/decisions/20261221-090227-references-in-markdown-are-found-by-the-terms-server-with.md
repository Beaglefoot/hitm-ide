---
id: 20261221-090227
status: active
date: 2026-12-21
topic: index
origin: session 3f45737e #2
---
# References in Markdown are found by the terms server, with the panel's rules, and F12 on a ticket opens its record

A Markdown file gets hover cards for the forms the panel reads in a reply: document
references (`[[P13]]`, a plain `P13` where a file defines it, `DESIGN.md#outline`, a
link to a heading), ticket keys, `owner/repo#12` and issue links, and file paths that
exist, beside the file first, as a Markdown link reads them, else in the project.
Fenced code is code; inline code counts only when it is wholly a path or a heading, as
in the panel. The terms server finds them, with the panel's rules; VS Code's client
draws each card as the panel's.

They are coloured as the panel colours them, in the theme's colours: a plan item, a
heading or a file in the link colour, a ticket in it and bold, a missing item in the
error colour with a wavy underline. A term word inside a reference takes the
reference's colour. The terms server sends them as semantic tokens of their own types;
VS Code's client takes them out and draws them as decorations, and another editor
colours the tokens its own way.

F12 opens a document reference at its line, a file at its line, and a ticket's record
in `.claude/tickets/`: Go to definition, from the server, in every editor. Ctrl+click
opens a document reference and a file as F12 does, and a ticket's page in the
browser, as a click in the panel does; on a ticket it is a document link from the
server, so other editors get it too.

## Why
From the server, so another editor gets them too. A token's colour cannot name a theme
colour, hence the decorations. A ticket's record is its definition: what HITM knows of
it, readable offline, and where Find references and the peek can open at a line, which
a page in the browser is not. F12 used to open the page, through a command of HITM's
own, since a definition provider cannot open a browser; with the record as its
definition, F12 is the editor's own Go to definition again, and the browser stays one
Ctrl+click away.
