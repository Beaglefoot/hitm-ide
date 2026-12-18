---
id: 20261218-120827
status: active
date: 2026-12-18
topic: index
origin: session 456e1088-9188-4e44-be16-d54bccc4977a message 60967335-d851-4d5c-a16e-520d5605c060
gist: "Once they're settled, I'd suggest promoting #1–#3 to ADRs, since they shape how the archive works beyond this session. → agree. Go ahead"
---
# Archived origin transcripts live in ~/.claude/hitm/transcripts/<project>/, outside the editor's storage

HITM keeps its copies of origin transcripts in `~/.claude/hitm/transcripts/<project>/`
(under `CLAUDE_CONFIG_DIR` when that is set), one `<session>.jsonl` each, where
`<project>` is the folder name Claude Code gives the project in `~/.claude/projects/`.
Reading a session, HITM tries Claude Code's transcript first and the archived copy
after it.

## Why
Next to Claude Code's own folder, the archive is found the same way from any tool:
`terms`, `dec` and other editors can read it as well as VS Code. VS Code's extension
storage is private to one editor and is lost when the extension is removed. Claude
Code's own folder is the one its cleanup empties.
