---
id: 20261221-084953
status: active
date: 2026-12-21
topic: decisions
origin: session 3f45737e #4
---
# An ADR file has a CodeLens on its title line counting its places in code, which opens Find references

An ADR file in `docs/decisions/` has a CodeLens on its title line that counts the
places in the project's code that cite it (`3 places in code`). Clicking it opens Find
references for the ADR, which lists those places and the others, in documents and in
conversations. An ADR no code cites has no lens.

## Why
A lens earns its place where it says what the line does not. An ADR's text cannot say
where it is carried out; the count tells the reader at a glance whether the decision
reached the code, and the click goes there. A lens over the code that cites an ADR
would repeat what the coloured citation and its card already say, so there is none.
