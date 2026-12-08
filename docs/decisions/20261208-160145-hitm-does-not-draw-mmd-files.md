---
id: 20261208-160145
status: active
date: 2026-11-24
topic: diagrams
---
# HITM does not draw `.mmd` files

HITM does not draw `.mmd` files.

## Why
Drawing one beside its text is what Mermaid extensions already do; what HITM would add
is hover cards on boxes that cite terms, which matters only if diagrams live in `.mmd`
files full of term references. Claude's diagrams arrive as fences in replies, which
the panel draws, and diagrams kept in the repository sit in Markdown files, where
GitHub draws them. A second webview for this did not pay for itself.
