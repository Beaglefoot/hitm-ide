---
id: 20261221-091335
status: active
date: 2026-12-21
topic: index
origin: session 3f45737e #9
---
# The shared indexer is called places

The tool that keeps the project's index is called `places`: `places index` brings
the index up to date, and `places where` lists the places it recorded. `terms where`
keeps answering for terms, from the same index.

## Why
A place is what the index records, and the word already names it across the design
(a place in a file, a place in a conversation). `where` is a shell built-in in zsh,
and `index` too generic a name to put on PATH.
