---
id: 20261216-144051
status: active
date: 2026-12-16
topic: index
origin: session f4dc8cb2 #37
---
# `terms rm` and `terms reopen` put and take back a not-here mark at a place, and `terms N` lists them

`terms rm N @ path:line` puts a not-here mark on a place (`:COL` picks one of several
words on the line); `terms reopen N @ path:line` takes it back, and `terms reopen N @
path` takes back every not-here mark of N in that file, including ones whose words
have changed. `terms N` lists the not-here marks with the lines they cover now, or says
one no longer matches. Removing a word from an entry drops its not-here marks. Claude
puts one on a place only when the user says the word means something else there.

## Why
A not-here mark is a judgment about one place (ADR 20261208-160154), so the commands
name the place. Taking back a whole file's covers those whose words were rewritten and
can no longer be named. A not-here mark is shared with the team, so Claude never puts
one to quiet a check.

Written from DESIGN.md, where it was settled in session 19f5dff8 (#5), and built in
commit 1259ac3 (P44).
