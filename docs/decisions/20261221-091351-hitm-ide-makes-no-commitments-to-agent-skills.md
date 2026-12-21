---
id: 20261221-091351
status: active
date: 2026-12-21
topic: architecture
origin: session 3f45737e #13
---
# hitm-ide makes no commitments to agent-skills

`dec` lives in this repository, in `tools/dec/`, beside `tools/terms/` and
`tools/places/`, and is developed, tested and released here, as the other tools are.
hitm-ide makes no commitments to agent-skills, where `terms` and `dec` were first
written: a tool's folder need not stay self-contained for a copy to be taken from it,
and how agent-skills keeps up with changes here is its own concern.

## Why
The extension ships `dec` and reads what it writes (the ledger, `dec path`,
`dec index`, `dec promote`), so the two are tested and released together. Keeping each
folder copyable for another repository would constrain how the tools are laid out
(one plugin over `tools/`, a shared indexer beside them) for a consumer this project
does not serve.
