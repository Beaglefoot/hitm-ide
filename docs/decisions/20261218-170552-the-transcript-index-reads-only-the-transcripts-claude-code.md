---
id: 20261218-170552
status: active
date: 2026-12-18
topic: index
origin: session 89bafd51 #3
---
# The transcript index reads only the transcripts Claude Code still keeps

The transcript index reads the transcripts in the project's folder of Claude Code
(`~/.claude/projects/<project>/*.jsonl`, under `CLAUDE_CONFIG_DIR` when set), and
nothing else: not HITM's archive of origin transcripts. Subagents' messages are left
out. A fork's copy of its parent's history (entries with `forkedFrom`) lists no
places, since the parent's transcript has them, though its messages still count in
the numbering. When Claude Code deletes a transcript, its places go with it on the
next run.

## Why
Claude Code's cleanup (`cleanupPeriodDays`, 30 days by default, as the user sets it)
bounds what the index can grow to, so nothing piles up. The archive exists for Go to
origin and keeps whole transcripts only while something names them; reading it would
make the index outlive the conversations it points to. The copy in a fork would list
every passage twice.
