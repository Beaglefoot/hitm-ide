---
id: 20261217-102449
status: active
date: 2026-12-17
topic: terms
origin: session ba018f58 #4
---
# CI installs `terms` with pip from hitm-ide's git URL at a `terms-v` tag

`terms` installs on its own, as CI needs it, with
`pip install "git+https://github.com/Beaglefoot/hitm-ide.git@terms-v<version>#subdirectory=tools/terms"`.
`tools/terms/pyproject.toml` packages the script as it is, with Pygments as a
dependency pinned to the wheel the extension and the plugin bundle. A release is a
version in `pyproject.toml` and the plugin's `plugin.json`, which must agree, tagged
`terms-v<version>`, so CI can pin the same version the extension ships.

## Why
A package installs with one line, puts `terms` on PATH, and pins by tag. A single-file
download does not work, as `terms` needs its data and Pygments beside it; taking it
out of the extension's package ties CI to extension releases; publishing to PyPI
would make private code public. `pip` rather than `pipx`, as CI images often lack
`pipx`. The `terms-` prefix keeps these tags apart from the extension's versions.
