---
id: 20261208-160159
status: active
date: 2026-12-04
topic: decisions
---
# `CLAUDE.md` imports the ADR index, which stays short

The project's `CLAUDE.md` imports the generated index (`@docs/decisions/INDEX.md`), so
any agent session sees the titles, with or without HITM or the `dec` plugin; full text
is read from the files on demand. `dec promote` adds the import when neither
`CLAUDE.md` nor `.claude/CLAUDE.md` has it (making `CLAUDE.md` in a project without
one), so the first real ADR brings it, in the same commit. `dec index` never touches
these files.

`AGENTS.md`, read by other agents, cannot import a file, so `dec promote` adds a line
pointing to the index instead, and only to an `AGENTS.md` that exists: it never makes
one.

`INDEX.md` stays short: the active decisions grouped by topic (those without one under
Other), each one line with its id linked to the file and its title, then the replaced
ones in a short list naming what replaced each.

## Why
Every session should know what was decided, but only the titles are worth the context
each session pays for; the text is a read away. `dec index` stays out of these files
because the editor runs it whenever ADR files change, and a checkout whose ADRs are
only test files must not gain an import.
