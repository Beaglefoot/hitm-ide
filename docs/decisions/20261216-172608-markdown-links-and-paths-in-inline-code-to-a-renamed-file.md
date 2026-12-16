---
id: 20261216-172608
status: active
date: 2026-12-16
topic: terms
origin: session 7ebbc044 #2
---
# Markdown links and paths in inline code to a renamed file are rewritten, in their own group

When a term rename moves files, HITM rewrites the paths to them written in the
project's Markdown: link targets, reference definitions (`[t]: <path>`) and paths in
inline code (with a `/` or an extension, a `:12` or `#L12` after it kept). Each is
written in its own form, relative or from the root, its anchor kept, in the
"Paths to renamed files, in Markdown" group of the Refactor Preview, ticked. Only a
path that resolves to a project file or folder changes: a bare file name, a web
link, a missing or ignored file, and a link written inside inline code stay as
written.

## Why
A doc that links to a renamed file would otherwise point at nothing after the
rename. Resolving each path against the project keeps the rewrite to real
references; a bare name is a mention of a word, not a path to follow.
