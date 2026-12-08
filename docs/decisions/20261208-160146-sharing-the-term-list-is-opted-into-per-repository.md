---
id: 20261208-160146
status: active
date: 2026-11-24
topic: terms
---
# Sharing the term list is opted into per repository

`terms` keeps the list out of git (`.git/info/exclude`) until `terms share`; once
someone commits it, every clone keeps it shared.

## Why
A repository where one person uses `terms` alone stays clean.
