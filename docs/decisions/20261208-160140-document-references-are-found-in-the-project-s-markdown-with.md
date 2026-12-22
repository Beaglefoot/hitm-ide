---
id: 20261208-160140
status: active
date: 2026-11-21
topic: references
---
# Document references are found in the project's Markdown with no setting

Document references are items the project's Markdown files define, found with no
setting: every heading, and numbered list items such as `- [ ] P13: …`. A prefix
counts once a file has three items with it, so a stray `- Q1: …` does not start a
kind; D, T, M and S are never taken, as the panel's own references use them.

An item is cited as `[[P13]]` or plainly as `P13`, in replies and the user's messages
alike. A plain one is linked only where a file defines it, and only in capitals, so a
`P7` meaning something else is never an error; `[[P99]]` with no such item is red.
When two files define one key, the first in path order wins and its card links the
other definitions, each opening its file at the line.

## Why
Claude and commit messages write plan items plainly, so the plain form has to count.
A declared setting was turned down: the rule that a plain item links only where a file
defines it already keeps `P1` meaning a priority from linking, so a setting would only
add setup.

## Amended 2026-12-16

origin: session f4dc8cb2 #26

**Document references are read from the project's git file list, up to 2000 files of 512 KB, in the background**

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

## Amended 2026-12-22

origin: session 01e08983-b8b7-44fc-9c60-e5d4b4a8fd22 message 2e851b08-596d-4d83-a400-1675904c493b

**Every Markdown file is read, and what each holds is kept in .claude/hitm/documents.json between windows**

There is no limit on the number of files; the 512 KB limit per file stays. The items
read from each file are kept, with its size and modification time, in
`.claude/hitm/documents.json` beside the index, shared by the extension and the terms
server and listed in `.git/info/exclude`. A window opening again reads only the files
whose size or time changed. After a change, only the files the watcher names, and
files new to git's list, are read; when the watcher names none, every file is checked.
A cache written for another folder is ignored.

## Why
The 2000-file cap left document references missing in large repositories, which
waiting for the indexer did not fix. Keeping the items on disk makes a large
repository cost one full read, not one per window. Keeping the cache in memory only was
weighed and lost: each new window would read every file again. One file beside the
index keeps both readers in step and out of git, as the index already is.
