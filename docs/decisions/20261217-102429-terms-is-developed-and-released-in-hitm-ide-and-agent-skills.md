---
id: 20261217-102429
status: replaced by 20261221-091349
date: 2026-12-17
topic: terms
origin: session ba018f58 #1
---
# `terms` is developed and released in hitm-ide, and agent-skills syncs its copy from here

The `terms` tool lives in this repository, in `tools/terms/`, and is developed,
tested and released here. agent-skills, where it was first written, keeps a copy that
it syncs from this folder on its own; changes are not made there first. Tools HITM is
built on sit side by side under `tools/`, one folder each, so `dec` can follow the
same way. The repository's `.claude-plugin/marketplace.json` lists them as plugins.

## Why
The extension ships `terms` and the terms server must read files as `terms` does
(ADR 20261208-160115, amended), so the two are tested and released together. Bundling a pinned
copy from agent-skills would have kept two places to change, and copying from an
agent-skills checkout at build time would need that checkout on every machine that
builds. Installing from agent-skills was not an option either: this repository is on
GitHub, agent-skills on a GitLab instance that GitHub cannot reach, so neither can
fetch from the other.
