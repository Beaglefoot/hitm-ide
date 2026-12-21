---
id: 20261217-115718
status: active
date: 2026-12-17
topic: decisions
origin: session 28103115 #2
---
# CI installs `dec` with pip from hitm-ide's git URL at a `dec-v` tag

`dec` installs on its own, as CI needs it, with
`pip install "git+https://github.com/Beaglefoot/hitm-ide.git@dec-v<version>#subdirectory=tools/dec"`.
`tools/dec/pyproject.toml` packages the script as it is, with no dependencies. A
release is a version in `pyproject.toml` and the plugin's `plugin.json`, which must
agree (a test checks), tagged `dec-v<version>`.

## Why
It follows ADR 20261216-143749 (amended) for `terms`: a package installs with one line, puts the
tool on PATH and pins by tag, without tying CI to extension releases or publishing
private code to PyPI. CI has a use for it: `dec index --check` fails when
`docs/decisions/INDEX.md` is out of date or two ADRs share an id. The `dec-` prefix
keeps these tags apart from the extension's and from `terms-v` ones.
