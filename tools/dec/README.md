# `dec`: the decision ledger

Over a long task Claude raises decisions faster than you can settle them, and the open ones sink into the scrollback. `dec` keeps a ledger of them per Claude session, inside the project, without changing how Claude works. Each decision has a number, a status (`open`, then `decided` once you decide it, then `promoted` once you promote it to an ADR), a concise recommendation, and the answer: whatever was actually agreed, in as many words as it takes. There is no options field, because agreements come in free form.

It is developed and released here, in hitm-ide, and the HITM extension relies on it;
Its skill and hook are part of the `hitm` plugin, whose folder is `tools/`; this
folder holds the tool, its rules, its tests and its packaging.

- **`scripts/dec`** — shell tool for any pane. `dec` lists the ledger (open first, then decided, long cells clipped), `dec 3` shows decision 3 in full, `dec 3 we keep the cache` records that answer and marks it decided, `dec n` shows the oldest open decision and `dec n …` settles it and shows the next, `dec add Where to store blocks -r home` adds one (`-a ANSWER` adds it already decided), `dec rec 3 …` and `dec edit 3 …` change one field, `dec reopen 3`, `dec rm 3` (numbers are never reused), `dec count`, `dec path`. Free text needs no quotes. Each Claude Code session has its own ledger, kept in the project as `.claude/decisions/<session id>.json` (commit or gitignore the directory as the repo prefers); the project is the main checkout of the git repository containing the current directory, so subdirectories and worktrees share the directory. Inside Claude Code the session comes from `CLAUDE_CODE_SESSION_ID`; from another pane `dec` uses the project's most recently changed ledger, `-s aaaa1111` picks one by prefix, `dec sessions` lists them with age and counts, and `-d DIR` picks another project.
- **`dec index`** — the project's lasting decisions, apart from the ledgers: one Markdown file each in `docs/decisions/` of the current checkout, named by id (the UTC creation time, `20261106-163402`) and a slug, front matter optional (`id`, `status: active` or `replaced by ID`, `date`, `topic`, `origin`), the first heading as title. `dec index` writes `docs/decisions/INDEX.md` from them: active decisions by topic, then the replaced ones, each linked by id. It reports two files sharing an id and exits 1; `dec index --check` writes nothing and fails when the index is out of date or an id repeats, for CI. The HITM editor runs it when a decision file changes.
- **`dec promote N`** — promotes decided row N to an ADR: `dec promote 3 -t Side discussions fork the main session --topic side-discussions` writes `docs/decisions/<id>-<slug>.md` with the decision and its reasons from stdin (the row's answer without it), front matter with its origin: `origin: session <id> message <id>` and a `gist:` line, naming the message the row was settled in (`dec N ANSWER` and `dec add … -a` note it from the session's transcript: the newest message the user wrote, quoted, after Claude's last sentence before it when it is short), else `origin: session <id> #3`; rewrites `INDEX.md`, and the row becomes `promoted`, with the ADR's id. It also makes agent sessions see the index: the project's `CLAUDE.md` gets `@docs/decisions/INDEX.md` when neither it nor `.claude/CLAUDE.md` imports it yet (`CLAUDE.md` is made if the project has none), and an existing `AGENTS.md`, which cannot import, gets a line pointing at the index; it never makes an `AGENTS.md`. `dec index` leaves both alone, so running it in a checkout whose ADRs are only test files adds nothing. `--replaces ID` sets that file's status to `replaced by` the new id. `dec promote 3 --amends ID` instead appends the row to ADR ID's file, under `## Amended <date>` with its origin, the text above left as written, for a change that leaves that ADR's title true; no file is added and the index does not change. A promoted row is not changed: answering it again, `dec edit` and `dec reopen` refuse and point at `--amends` and `--replaces`. Without `-t` it shows the row and the topics in use: `/dec promote 3` hands that to Claude, which writes the title, the decision on its own and `## Why` from the conversation and runs it. `dec sync` names the decided rows not promoted, and the session rule has Claude suggest promoting a decided decision that shapes the project.
- **`/dec …`** — the same from inside Claude Code (skill `dec`; the tool runs before the model turn). At session start the plugin injects `rule.md`, a bookkeeping instruction: record each decision put to you with `dec add` before the reply and cite its number, record answers as they are agreed. It changes nothing about how decisions are presented. In a checkout with ADRs in `docs/decisions/` it also injects `adr-rule.md`: when code Claude writes carries out an ADR, cite it in a comment just above that code, `ADR <id>` and a short clause on what it requires there, so the code says why it is like that. `/dec sync` is the catch-up: Claude files the decisions from the conversation that the ledger does not have yet, records the answers you already gave, and shows the table.
- **Status line** — `dec statusline` reads the JSON Claude Code pipes to the `statusLine` command and prints `dec:N`, the open count for that session's project (yellow when N > 0, dim at 0, plain with `NO_COLOR`). Given another status-line command it runs that on the same JSON first and appends the count to its first line, so it wraps whatever you use today:

```json
"statusLine": {
  "type": "command",
  "command": "\"$HOME/.local/bin/dec\" statusline \"$HOME/.claude/statusline.sh\""
}
```

## Install

**With HITM** there is nothing to install but Python 3.9 or later: the extension ships
`dec` in `dist/bin` and always runs that copy, whatever else is installed. It also puts
that folder first on PATH in the Claude sessions its panel starts and in VS Code's
terminals, so Claude's own `dec` calls there run the same copy. It writes nothing to
the home folder. Claude run in a terminal outside VS Code needs the plugin, and so
does the session rule: the extension ships the tool, not the plugin's hooks.

**As a plugin** from this repository's marketplace: `/plugin marketplace add` with the
repository's path or URL, then `/plugin install hitm@hitm`. The `hitm` plugin holds
every tool in `tools/` (`places`, `terms`, `dec`) with their skills and hooks; its
SessionStart hook keeps `~/.local/bin/dec` linked and injects the instruction, and the
skill is `/hitm:dec`; the status line is yours to wire, as above. If you installed the
`dec` plugin of earlier versions, uninstall it first, or the instruction is injected
twice. By hand: link `tools/skills/dec` into `~/.claude/skills/dec` and
`tools/dec/scripts/dec` into `~/.local/bin/`; the hook then needs registering in
`settings.json` as `tools/hooks/hooks.json` has it.

**On its own**, as in CI, `dec` installs with pip from this repository's git URL at a
release tag; it needs only the standard library:

```bash
pip install "git+https://github.com/Beaglefoot/hitm-ide.git@dec-v1.4.1#subdirectory=tools/dec"
```

The repository is private, so a CI job outside it needs a token that can read it, in
the URL. In CI, `dec index --check` fails when `docs/decisions/INDEX.md` is out of
date or two ADRs share an id, and writes nothing:

```bash
dec index --check
```

**A release** is a version in `pyproject.toml`, tagged `dec-v<version>`.

Tests (the CLI in temp projects, project and session resolution, the status-line
wrapper, the SessionStart hook, the skill's shell block, the packaging):
`uvx pytest tools/dec/scripts -q`, which `npm test` runs. `npm run typecheck` runs
ruff over `tools/` with `tools/ruff.toml`. On GitHub both run on every push that
touches `tools/` or `.claude-plugin/` (`.github/workflows/tools.yml`).
