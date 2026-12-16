---
id: 20261216-172609
status: active
date: 2026-12-16
topic: terms
origin: session 7ebbc044 #8
---
# Paths in code fences are rewritten where a whole word names a moved file from the project's root

In a code fence in Markdown, a term rename rewrites a whole word (between spaces,
quotes, brackets or shell operators) that names a moved file or folder from the
project's root: `cat src/hoverCard.ts` becomes `cat src/infoCard.ts`. A path
relative to the document, or a bare file name, is left.

## Why
A fence most often holds a command run from the project's root, and a path there
that names nothing after the rename is a broken instruction. Taking only whole words
that resolve from the root keeps the rewrite to what a shell there would read as
that file; anything else in a fence may be output or code, where a guess would do
harm.
