---
id: 20261216-172618
status: active
date: 2026-12-16
topic: terms
origin: session 7ebbc044 #3
---
# A term rename leaves ADRs as they are, their names and their text

A term rename changes nothing in an ADR in `docs/decisions/`: not its file name,
not the term in its text, not the paths written in it, not its diagram labels.
Code and other documents that cite it are renamed as usual.

## Why
An ADR is replaced by a new one, never rewritten (ADR 20261208-160158): it records
what was decided in the words of the time. Its id and slug are how it is cited, so
renaming its file would break every citation of it.
