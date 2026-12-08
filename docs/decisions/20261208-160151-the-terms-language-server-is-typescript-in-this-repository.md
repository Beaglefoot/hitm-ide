---
id: 20261208-160151
status: active
date: 2026-12-01
topic: terms
---
# The terms language server is TypeScript in this repository, and editor-neutral

The terms language server is written in TypeScript in this repository and runs in Node
over stdio. Each document belongs to the project `terms path` names for its folder;
the server follows that project's term list and the `terms` tool's index as they
change.

## Why
Editor-neutral, so Zed can run the same file. In this repository, so it shares the
panel's matcher (`src/core/termMatch.ts`).
