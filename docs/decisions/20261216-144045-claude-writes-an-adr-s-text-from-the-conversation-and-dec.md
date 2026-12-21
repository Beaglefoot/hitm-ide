---
id: 20261216-144045
status: active
date: 2026-12-16
topic: decisions
origin: session f4dc8cb2 #32
---
# Claude writes an ADR's text from the conversation, and `dec promote` writes the rest

Claude writes the ADR from the conversation: a title stating the decision, the
decision standing on its own (no ledger numbers), and `## Why` with the reasons and the
options weighed. `dec promote N -t TITLE --topic TOPIC [--replaces ID]` takes that text
on stdin (else the row's answer) and writes the rest: the id, the file name, front
matter with `origin: session <id> #N`, the index, and the row's status `promoted` with
the ADR's id. Without a title it shows the row and the topics in use, which is what
`/dec promote N` hands Claude. Only a decided row can be promoted, and only once.

## Why
Claude has the conversation, so it can write the reasons; the tool keeps the parts
that must be exact (ids, file names, the index) out of a model's hands. The ledger
row's number means nothing outside its session, so the text must stand on its own.

Written from DESIGN.md, where it was settled in session f2eb0b54 (#1), and built in
commit 2e1aa75 (P33).

## Amended 2026-12-17

origin: session a65c4dff-4c09-40cb-924e-499ebc0a7e78 #3

**An ADR's front matter names its origin by whole session and message ids, with the gist on a line of its own**

`dec promote` writes the origin of a decision that records one as
`origin: session <session id> message <message id>`, both whole, and the gist as
`gist: "…"`, a JSON string. A decision without a recorded origin gets
`origin: session <session id> #N`, the whole session id and its number in that
session's ledger. ADRs written before this, `origin: session f4dc8cb2 #12`, stay as
they are and still work.

## Why
The message id is what opens the session at the message; the first 8 characters of a
session can match more than one session across machines. Quoting the gist keeps a
`#` in it from being read as a comment. ADRs are not rewritten, so the older form is
read too.
