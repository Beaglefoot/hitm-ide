---
id: 20261217-192319
status: active
date: 2026-12-17
topic: terms
origin: session a65c4dff-4c09-40cb-924e-499ebc0a7e78 #4
---
# A term's origin is kept in its entry in the shared term list

`terms propose` writes the term's origin into its entry in `.claude/terms.json`,
beside its words and not-here marks, so it goes into git with the entry when the list
is shared. The T number stays local; the origin travels with the entry.

## Why
A teammate who did not take part sees where a term came from: the gist, and the
session if it is theirs. Keeping it in a local file would lose it with the clone.
