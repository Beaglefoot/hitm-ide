---
id: 20261217-115716
status: replaced by 20261221-091351
date: 2026-12-17
topic: decisions
origin: session 28103115 #4
---
# `dec` is developed and released in hitm-ide, the whole folder came over, and agent-skills syncs its copy from here

The `dec` tool lives in this repository, in `tools/dec/`, beside `tools/terms/`, and is
developed, tested and released here. The folder holds everything agent-skills kept in
its `skills/dec/`: the script, its tests, and the Claude Code plugin around it
(`SKILL.md`, `rule.md`, `adr-rule.md`, the SessionStart hook, `session_start.sh`,
`plugin.json`), plus a README of its own and the `pyproject.toml` that packages it.
The repository's `.claude-plugin/marketplace.json` lists it as a plugin. agent-skills,
where it was first written, keeps a copy that it syncs from this folder; changes are
not made there first.

## Why
It follows `terms` (ADRs 20261217-102429 and 20261217-102430), for the same reasons.
The extension ships `dec` and reads what it writes (the ledger, `dec path`, `dec index`,
`dec promote`), so the two are tested and released together. Bundling a pinned copy
from agent-skills would keep two places to change, copying from an agent-skills
checkout at build time would need that checkout on every machine that builds, and
neither repository can fetch from the other (GitHub and a GitLab instance GitHub
cannot reach). With only the script moved, the skill text, rules and hook would be
changed in two places.
