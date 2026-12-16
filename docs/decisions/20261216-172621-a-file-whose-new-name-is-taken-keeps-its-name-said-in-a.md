---
id: 20261216-172621
status: active
date: 2026-12-16
topic: terms
origin: session 7ebbc044 #10
---
# A file whose new name is taken keeps its name, said in a modal before the preview

When a file or folder a term rename would move has a new name another already has,
or another move gets first (a case-insensitive file system counts `A.ts` and
`a.ts` as one), it keeps its name. Before anything else is gathered, a modal names
each one and the name that is taken, with **Continue without it**, which goes on to
the Refactor Preview without that move, and **Cancel**, which stops the rename.

## Why
A move onto a taken name would overwrite a file. Said after Apply, or beside the
preview, the warning was easy to miss, and the rename was done by then. Asked first,
the user can rename or remove the other file and run the rename again, or go on
knowing what stays.
