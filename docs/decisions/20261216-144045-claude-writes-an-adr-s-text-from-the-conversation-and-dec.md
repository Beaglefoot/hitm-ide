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
