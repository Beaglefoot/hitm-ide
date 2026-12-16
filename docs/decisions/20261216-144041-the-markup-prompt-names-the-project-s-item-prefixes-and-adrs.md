---
id: 20261216-144041
status: active
date: 2026-12-16
topic: references
origin: session f4dc8cb2 #29
---
# The markup prompt names the project's item prefixes, and ADRs only where the project has some

When a session starts, the markup prompt (`src/core/prompt.ts`) tells Claude the item
prefixes the project's Markdown defines and the files that define them, so it cites
`P13` and knows where P13 is. Heading references are always in it. ADRs are in it only
when the project has files in `docs/decisions/`.

## Why
Claude cannot cite kinds of items it does not know exist, and a prompt that names
forms a project lacks costs tokens in every session for nothing.

Written from DESIGN.md, where it was settled in commit e220f6f (P69) and commit
e8a3edb (ADRs as document references).
