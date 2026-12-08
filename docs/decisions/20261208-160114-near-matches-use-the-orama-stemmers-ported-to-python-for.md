---
id: 20261208-160114
status: active
date: 2026-11-06
topic: terms
---
# Near matches use the Orama stemmers, ported to Python for `terms`

Near matches are found with a stemmer for English (Porter) and Russian (Snowball),
from `@orama/stemmers`, then edit distance for typos (words of 5+ letters only). This
serves the terms server and the panel's check of the user's messages. `terms` stems
with the same two stemmers, rewritten in Python; `test/stems.json` holds words and the
stems Orama gives them, and a copy beside the tool's tests checks the Python against
it.

## Why
The editor, the panel and `terms where` have to agree on what counts as the same word.
The rewrite keeps `terms` to Python's standard library, and the shared stems file keeps
the two in step.
