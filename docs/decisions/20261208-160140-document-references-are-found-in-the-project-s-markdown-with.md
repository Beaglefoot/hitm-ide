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
