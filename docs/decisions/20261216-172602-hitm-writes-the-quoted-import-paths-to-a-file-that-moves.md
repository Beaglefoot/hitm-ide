---
id: 20261216-172602
status: active
date: 2026-12-16
topic: terms
origin: session 7ebbc044 #5
---
# HITM writes the quoted import paths to a file that moves into a renamed folder

A language's rename of an import changes the file's name only within its folder, so
no language renames the imports of a file that moves into a renamed folder
(`./hover-card/index` → `./info-card/index`). HITM writes those itself: each quoted
relative path in code that names such a file, or the renamed folder, gets the
folder's new name in each part, with its extension as written (none, `.ts`, `.js`
for a `.ts` file), in the same Imports group of the Refactor Preview. Imports written
another way (a Python package path) are named in a message.

## Why
Without it, every import into a renamed folder breaks after Apply. A quoted
relative path is plain enough to rewrite without the language: it resolves against
the file it is in, and renaming its parts keeps it as deep, so it stays right. A
module path in another form needs the language's own rules, so it is reported rather
than guessed.
