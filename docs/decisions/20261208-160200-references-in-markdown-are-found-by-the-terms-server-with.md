---
id: 20261208-160200
status: replaced by 20261221-090227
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
