---
id: 20261208-160147
status: active
date: 2026-11-24
topic: terms
---
# `GLOSSARY.md` is kept in step with the term list through a template a model learns once

`GLOSSARY.md` is kept in step with the list rather than generated from it. A template
maps entries to the glossary's text both ways: `entry` is fixed text with the fields
`{term}`, `{idea}` and `{retired|, }` (a list and its separator), with optional parts
in `[...]`; `between` is the text between two entries; `after` and `before` are whole
lines that bound the entries, needed only when the text around them would read as
entries too; `order` says whether a new entry is sorted in or appended. Text before
the first entry and after the last is the file's own and is kept as it is. Code builds
a writer and a reader from them. The settings and the glossary's path live under
`glossary` in `terms.json`, so every clone uses the same ones.

`terms glossary analyze [PATH]` writes the settings, and is the only step that uses a
model. From a shell it asks `claude -p`; inside Claude Code the session writes them and
hands them over with `--settings`. `terms` accepts them only when reading the glossary
with them and writing it back reproduces the file byte for byte, and they read at
least one entry; otherwise it shows what does not fit, and the model revises them, up
to three tries from a shell. The model may answer that the file is not a glossary at
all, and nothing is saved. `order` is taken from the entries. The user sees the
settings and every entry they read, and confirms before they are saved. With no
glossary it takes the default settings without a model: a `##` section per settled
term, so sections are [document references](../../DESIGN.md#references-in-text), with
retired words as `Not: …`; a glossary with no entries yet takes them too. When the team
changes its style, the round trip fails and analyze runs again.

`terms glossary sync` keeps both sides in step, both ways, without a model. It refuses
a glossary that analyze has not read, and settings that no longer read it back or read
no entries from it. The local file keeps each term's base, as it was at the last
glossary sync:

- changed only in the list: the entry is rewritten in place, or inserted in order;
- changed only in the glossary: the edit goes into the list, and an entry a teammate
  wrote becomes a settled term, which is how an existing glossary is adopted;
- changed on both, or never synced and different: a conflict for the user;
- removed from the glossary: the term is not dismissed without asking;
- defined in the glossary under a word the list retires: a conflict whose only fix is
  removing it from the glossary.

A conflict names the term in quotes and the two sides by their files (`terms.json` and
the glossary's path), shows both versions, and spells out what each choice does. In a
terminal it asks; otherwise it lists the conflicts and exits 1, for CI, until
`--take terms|glossary [TERM]` settles them. A field the team's format has no place for
(retired words, say) lives only in `terms.json`. Glossary sync creates the glossary
when there is none, runs after each change to an entry once the glossary has been
synced, and the indexer runs it when the glossary changes and shows the conflicts it
leaves.

The CLI keeps to those two commands for the glossary: none to write, check or import
one separately.

## Why
A team may already keep a glossary with its own format and rules, so HITM adopts the
file rather than replacing it. Only a model can tell a team's entries from its other
headings, so it learns the template once, and the byte-for-byte round trip proves the
template right before anything is written. After that, sync needs no model. Refusing
settings that no longer read the glossary keeps a changed style from being taken for an
empty glossary.
