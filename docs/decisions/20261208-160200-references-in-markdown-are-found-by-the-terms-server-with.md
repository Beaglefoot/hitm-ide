---
id: 20261208-160200
status: active
date: 2026-12-04
topic: index
---
# References in Markdown are found by the terms server, with the panel's rules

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

F12 and Ctrl+click open a document reference at its line and a file at its line; on a
ticket they open its page in the browser, as a click in the panel does. Ctrl+click on
a ticket is a document link from the server, so other editors get it too. F12 is
HITM's own command, in Markdown and in code (P89), which opens a ticket and otherwise
goes to the definition.

## Why
From the server, so another editor gets them too. A token's colour cannot name a theme
colour, hence the decorations. A definition provider cannot open a browser, since VS
Code also asks it while Ctrl is held over a word, hence F12 as HITM's own command.

## Amended 2026-12-21

origin: session 3f45737e-704c-49fa-9c8c-fde22aa62ec9 #2

F12 on a ticket opens its record in `.claude/tickets/`: Go to definition, from the
server, in every editor. Ctrl+click still opens its page in the browser, as a click in
the panel does, through the server's document link. F12 is no longer HITM's own
command.

## Why
A ticket's record is its definition: what HITM knows of it, readable offline, and
where Find references and the peek can open at a line, which a page in the browser is
not. HITM's own F12 command existed only because a definition provider cannot open a
browser; with the record as the definition, the editor's own Go to definition serves.
