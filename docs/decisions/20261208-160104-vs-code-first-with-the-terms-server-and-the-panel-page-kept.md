---
id: 20261208-160104
status: replaced by 20261222-093543
date: 2026-11-06
topic: architecture
---
# VS Code first, with the terms server and the panel page kept editor-neutral

HITM is built for VS Code first. The terms language server stays a separate process
and the panel page stays plain web code, so Zed can follow.

## Why
VS Code is the more established ground for an extension like this; Zed is faster.
Zed extensions cannot draw panels or webviews today, but they can run language
servers, so keeping the server and the page editor-neutral leaves the way open.
