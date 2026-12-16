---
id: 20261216-143744
status: active
date: 2026-12-16
topic: terms
origin: session f4dc8cb2 #21
---
# A term rename starts with F2 or Rename… on a settled term, and writes each place in its own case and number

Renaming a term starts with F2 on the term or an inflection of it, in a document or a
comment, or with **Rename…** on a settled term's card (the editor's hover and the
panel's). F2 on the term in a Markdown heading renames the term, not the heading. F2
on a retired word says it is retired and that Replace writes the term; an open entry
is settled first.

The rename writes the term and its inflections only, wherever Find references lists
them: Markdown, code comments, the glossary. Retired words keep their diagnostics,
whose Replace then writes the new term. Each place keeps its case and number (`Hover
cards` becomes `Info cards`, `HOVER CARD` becomes `INFO CARD`); another inflection
(`наборы фич`) gets the new term as written, in its own group of the preview (ADR
20261216-135425). A code name in a comment is written in its style (`hoverCard`
becomes `infoCard`). A diagram's `[[hover card]]` label in a Mermaid fence, which
prose reading skips, is found in the project's Markdown and renamed too. Inline code
is a mention and stays.

## Why
F2 is VS Code's rename key, so a term renames as a symbol does. A retired word is not
the term, and Replace already says what to do with it. Writing only the term and its
inflections keeps the rename to the places that name the idea now, and retired words
stay flagged, so nothing is lost. Case and number keep each sentence reading as
before; an inflection in another language cannot be rebuilt from the new term, so it
waits for a tick.

Written from DESIGN.md, where it was settled in session f58b8423 (#2–#4), and built in
commit c015f65 (P28).
