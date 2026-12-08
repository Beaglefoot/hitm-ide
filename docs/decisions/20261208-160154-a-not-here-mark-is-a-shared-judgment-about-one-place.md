---
id: 20261208-160154
status: active
date: 2026-12-02
topic: index
---
# A not-here mark is a shared judgment about one place

A not-here mark lives in `.claude/terms.json` under its entry (`not_here`), goes into
git with the same `terms share` opt-in, and a place marked once stays marked for the
team.

A not-here mark covers one place, not a whole file. It names the file, the entry's word
and the words around it on its line (up to four on each side, code blanked as prose is
read), not a line number: it follows the line when lines above it move, and lapses
when that sentence is rewritten. Two places with the same words around them are both
covered, and the command says so.

A place with a not-here mark drops out of everything that counts uses: `terms check`,
the index and `terms where`, and in the editor the hover card, the colour, find
references and the card's count. The Stop hook reads Claude's replies, which are not
places in files, so not-here marks do not apply there.

## Why
A not-here mark is a judgment, not data that can be rebuilt from the files, so it is
shared with the term list. It lapses when its sentence is rewritten since the meaning
may have changed.
