---
id: 20261216-144038
status: active
date: 2026-12-16
topic: references
origin: session f4dc8cb2 #26
---
# Document references are read from the project's git file list, up to 2000 files of 512 KB, in the background

The Markdown files that document references are read from are the ones git tracks or
would track (untracked, not ignored), else a walk that skips `node_modules` and build
folders; up to 2000 files, none over 512 KB. They are read in the background when the
panel opens and again when one changes, only those that changed. A larger repository
waits for the indexer.

## Why
Git's list is the project as its team sees it, with ignored and generated files
already left out. The limits keep a first read quick in a large repository; reading
in the background and only what changed keeps the panel from waiting on it.

Written from DESIGN.md, where it was settled in session 2c8ad1ff (#6), and built in
commit e220f6f (P69).
