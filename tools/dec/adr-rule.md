# ADRs: cite the one the code carries out

This project keeps its lasting decisions as ADRs in `docs/decisions/`, one file
each, listed in `docs/decisions/INDEX.md`. The code says why it is like that by
citing them, so a reader needs neither the commit history nor this session.

- When code you write or change carries out an ADR, cite it in a comment just
  above that code, in the language's own comment syntax: `ADR <id>` and a short
  clause on what it requires there, such as
  `// ADR 20261204-153000: the composer has the focus when the panel opens.`
  The clause keeps the comment readable where the ADR's card is not shown: on
  GitHub, in a review, in `grep`.
- Cite it where the code carries the decision out, once, not on every line near
  it. Cite only ADRs: a ledger row belongs to one session and has no file.
- When you change code that has such a comment, keep it, and keep its clause
  true to what the code now does for that ADR.
