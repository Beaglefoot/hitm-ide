---
id: 20261208-160107
status: active
date: 2026-11-06
topic: references
---
# Claude writes Markdown with short references, and the panel resolves them

Claude writes Markdown plus HITM's references (`[[T3]]`, `PLT-123`, `P13`, ...); the
panel turns them into links, hover cards and diagrams. No raw HTML.

## Why
Rich where the user reads, cheap where Claude writes: no HTML per reply, and the same
text still reads fine in a terminal.
