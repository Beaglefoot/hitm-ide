---
id: 20261208-160141
status: active
date: 2026-11-21
topic: conversation-panel
---
# Copy buttons show on hover, and a reply is copied by the turn

Copy buttons are hidden until the pointer is over what they copy (the message, the
reply that holds them, the fence) or the keyboard reaches them; they keep their place
while hidden, so nothing moves when they show. They are muted icons from VS Code's own
set (Codicons, inlined as SVG, so they follow the theme): the copy icon, and the
Markdown logo for the Markdown copy. Hovering one says what it copies; after a click it
shows a tick for a moment.

A reply is copied by the turn: the text Claude wrote between the user's message (or a
command sent to Claude) and the next one, its text blocks a blank line apart and the
tool calls between them left out. One pair of buttons sits under the turn's last text,
and moves down as the turn grows. The copy button copies the plain text the panel
shows, for pasting where Markdown does not render; the Markdown button after it copies
what Claude wrote, references such as `[[D3]]` as typed, for pasting where Markdown
renders. The plain text has references as shown, list items with their bullets or
numbers, a table's cells a tab apart, and a diagram as its Mermaid source, since a
drawing has no text.

## Why
Selecting a long reply by hand is slow and picks up the rendered text, not the
Markdown Claude wrote. Hidden buttons keep a long conversation from being strewn with
icons. Buttons under every text block would put a pair under each one-line note
between tool calls.
