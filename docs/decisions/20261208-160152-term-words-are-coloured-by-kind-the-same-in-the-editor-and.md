---
id: 20261208-160152
status: active
date: 2026-12-01
topic: terms
---
# Term words are coloured by kind, the same in the editor and in the panel

Every word with a card is coloured, by kind, as semantic tokens from the terms server:
a settled term (`hitmTerm`, teal), a retired word (`hitmRetiredWord`, amber like
`editorWarning.foreground`) and an open entry's word (`hitmOpenWord`, purple). The
extension ships these colours, with darker ones for themes named Light, and turns on
semantic highlighting for Markdown; the user's `editor.semanticTokenColorCustomizations`
override them per type. A change to the term list recolours open documents.

The conversation panel colours term words as the editor does: the same three colours,
read from `editor.semanticTokenColorCustomizations` for the active theme, the user's
overrides included, and sent to the panel with the theme. A retired word also has an
amber wavy underline, as its diagnostic gives it in the editor; a hint has a dotted
underline across the whole match in the editor's hint colour, the text uncoloured, in
the panel and in the editor alike. VS Code would draw a hint as three dots under its
start, so its client keeps the server's near-match hints from VS Code's diagnostics and
draws them itself, as that underline with the hint's text on hover; Ctrl+. still sends
them to the server for their quick fixes. Another editor gets the hints as the server
sends them. A cited open entry (`[[T6]]`) is purple like its words, and a term's
status takes the same colours on its card and in the sidebar and outline: purple while
open, teal once settled.

## Why
So a word looks the same in a document and in a message. Semantic tokens from the
server let another editor colour the words too.
