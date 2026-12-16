---
id: 20261216-172619
status: active
date: 2026-12-16
topic: terms
origin: session 7ebbc044 #7
---
# A retired word in an ADR gets no diagnostic

The terms server raises no diagnostic on a retired word in an ADR, nor a hint on
an inflection of one. Other hints, hover cards and references in ADRs work as
everywhere.

## Why
After a term rename, every ADR that used the old term holds a retired word that only
a rewrite would clear, and an ADR is never rewritten (ADR 20261208-160158). A
diagnostic there is one nobody can act on, and it would bury the ones that can be.
