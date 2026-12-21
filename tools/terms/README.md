# `terms`: one name for each idea

In conversation and in documents written by others, one idea turns up under several words ("feature set", "feature group", "набор фич"). `terms` keeps one list per project of such ideas, the term settled for each, and where every word was seen, so the same word gets used everywhere from then on. It is separate from `dec`: its own entries, numbered `T1`, `T2`, …, its own count in the status line.

It is developed and released here, in hitm-ide, and the HITM extension relies on it.
Its skill and hooks are part of the `hitm` plugin, whose folder is `tools/`; this
folder holds the tool, its tests and its packaging.

- **`scripts/terms`** — shell tool for any pane. An entry is an idea, its words and a recommended term; `terms` lists open entries then settled ones with each word's sighting count, `terms 3` shows entry T3 with every sighting, `terms 3 feature view` settles it (its other words become retired; it warns when one is a single word like `sync`, which would be flagged in every everyday use), `terms n` walks the open ones. `terms propose a named set of features -w feature set @ docs/a.md:3 -w feature group -r feature view` adds one (a word without `@` was seen in the conversation; inside Claude Code it also notes its origin, the newest message the user wrote in the session's transcript, as session and message ids with a gist quoted from it, after Claude's last sentence before it when it is short, for HITM's Go to origin), `terms alias 3 -w FS set @ wiki.md:9` adds a word, `terms unalias 3 -w FS set` removes one with its sightings (never the settled term or the last word), `terms seen feature group` records another sighting, `terms rm 3` dismisses an entry (it stays on file so its words are not proposed again), `terms reopen 3`, `terms rm 3 @ docs/api.md:12` marks the word there "not this idea here" when it means something else at that place (`:COL` picks one of several on the line; `--text -` reads the file's text from stdin, as an editor holds it with unsaved edits; `terms reopen 3 @ docs/api.md[:12]` takes it back, with `--text -` too), `terms rec`/`edit`. `terms check FILE…` (or `-` for stdin) prints `path:line` for every retired word in prose, skipping code fences, inline code and `>` quotes, records each as a sighting (`-n` does not) and exits 1 when it finds any. A word matches whole words ignoring case; a part ending in `*` takes any ending, for inflected languages (`набор* фич*`). Longer words are matched first, so a retired `view` does not fire inside `feature view`.
- **Where it lives** — two files in the project (the main checkout of the git repository, shared by subdirectories and worktrees). `.claude/terms.json` is what a team can share: entries keyed by their term (an open one by its recommendation), sorted, with no T numbers and no sightings, so merges stay small; a key left twice by a merge stops every command until one is removed. It is added to the clone's `.git/info/exclude` when first written, until `terms share` takes it out; once committed, clones keep it shared. `.claude/terms.local.json` is always excluded: the T numbers this clone uses (an entry new to the clone gets the next number, oldest first) and the sightings. A sighting is `{"where": "docs/a.md:3" | "conversation" | "reply", "date", "session"}`: paths inside the project are stored relative to it, the session is the Claude session that saw it, ready for indexing later. A list in the old single file is split on the first run, keeping its numbers. A "not this idea here" mark is a judgment, not data, so it lives in `terms.json` with its entry (`not_here`: the file, the word and up to four words on each side on its line) and is shared with it; it holds while those words stay, so it survives lines moving and lapses when the sentence is rewritten. `terms check`, the index and `terms where` leave marked places out; the Stop hook reads replies, which have no place to mark.
- **Index** — the index is kept by `places` (`tools/places/`), the project's index, which `terms` needs beside it; this folder's `places_provider_terms.py` is its terms provider, and `terms index` and `terms where` run it. `terms index` records where the words of every entry that is not dismissed appear in the project's Markdown (tracked or not ignored, prose read as `terms check` reads it) in `.claude/hitm/index.json`, excluded from git (the `.claude/terms.index.json` of earlier versions is removed); each file keeps its size, time and hash, so a run reads only the files that changed, and a change to the words starts over. `terms where 3` (or a term, or any of its words) brings the index up to date and lists every place as `path:line`, marking retired words, so Claude asks it instead of grepping. The index and `where` also count inflections (`hover cards` for `hover card`, marked as such), found by stem with the English (Porter) and Russian (Snowball) stemmers of HITM's terms server (`src/termsServer.ts`), rewritten in Python from `@orama/stemmers`; `stems.json` beside the tests holds the stems Orama gives, so the two stay in step. `terms check` and the Stop hook stay exact. A mark on an inflection keeps its text as written. The index also reads the transcripts Claude Code keeps for the project (`~/.claude/projects/<project>/*.jsonl`, under `CLAUDE_CONFIG_DIR` when set): the user's own messages and Claude's text, not tool calls or their output, thinking, injected context, subagents' messages, or the history a fork copied from its parent (its entries carry `forkedFrom`), though the copy's messages are counted, so a fork numbers on from them as the panel does. A side discussion numbers its own messages from 1 (`S1.M1`), by the `[S1.M3]` it carries or else in order, and its first message counts as what the user typed, without the passage and the gist the panel sends before it. It keeps places only, never text: per transcript how far it was read, the number of the user's last message (`[M7]` as the panel numbers them, else the next), and each place as the message's id and number, who wrote it, and where its line starts in the file. A run reads only what a transcript added since, from its offset; one that no longer begins as it did is read again from the top, one Claude Code has deleted is dropped, and a change to the words starts the transcripts over as it does the files. `terms where` lists the conversations' places after the files', as `aaaa1111 M4 (you): pop-up (retired): <the line>` (`S1.M2` in a side discussion), sessions oldest first, reading the line back from the transcript. The places stay local, like the rest of the index. Once a glossary sync has run, every index run (`places index` too) runs it again, as the terms provider's step before it reads, when `GLOSSARY.md` or `terms.json` changed and keeps the conflicts it leaves in the index, for an editor to show.
- **Code** — a code file is read in its comments only, as `places` reads them: `terms comments PATH` (or `places comments PATH`) gives them as JSON (the file with everything else blanked, at its places), found by Pygments' lexer for the file's name; Pygments is bundled as its wheel in `tools/places/scripts/vendor/`, so nothing is installed. A code name in a comment (`hoverCard`, `HOVER_CARD`, `HTTPServer`) is read as its words, exact matches and inflections (never typos), split as HITM's terms server splits it; `names.json` beside the tests holds names and their parts, so the two stay in step. `terms index` and `where` read the code files git lists that Pygments has a lexer for, less what git says is not the project's own: ignored files and submodules, which it does not list, and files git attributes call vendored or generated (`linguist-vendored`, `linguist-generated`), as GitHub's linguist reads them, no folder name guessed at; `terms check FILE` and the not-here marks read code the same way. The editor's terms server keeps `places comments --serve` running and asks it for every code document, so both read the same comments. When several lexers claim a file's name (`.fs`: F# or Forth), its `linguist-language` attribute decides, else the editor's language, else Pygments' guess; when they would read its comments differently, `terms comments` says so, the editor asks, and `terms language '*.fs' F#` saves the answer in `.gitattributes`. `terms index` lists the names it had to guess.
- **`/terms …`** — the same from inside Claude Code. `/terms scan PATH…` has Claude read the documents, check them for retired words, and file an entry for every idea it finds under two or more words, with each place it saw them; `/terms sync` does the same for the conversation. It never edits the documents.
- **Hooks** — SessionStart links `~/.local/bin/terms` and injects `rule.md` with the project's settled terms: use them, file `terms propose` when two words for one idea come up, record sightings. The Stop hook checks each reply's prose; when it used a retired word it records the sighting and blocks once, asking Claude to restate only the affected sentences (the reply was already shown, so the correction follows it). The continuation runs with `stop_hook_active` and is let through.
- **Status line** — `terms statusline [CMD…]` prints `terms:N`, the open entries of the payload's project (yellow when N > 0, dim at 0), and wraps another status-line command like `dec statusline`, so both chain:

```json
"statusLine": {
  "type": "command",
  "command": "\"$HOME/.local/bin/dec\" statusline \"$HOME/.local/bin/terms\" statusline \"$HOME/.claude/statusline.sh\""
}
```

## Install

**With HITM** there is nothing to install but Python 3.9 or later: the extension ships
`terms` in `dist/bin` and always runs that copy, whatever else is installed. It also
puts that folder first on PATH in the Claude sessions its panel starts and in VS Code's
terminals, so Claude's own `terms` calls there run the same copy. It writes nothing to
the home folder. Claude run in a terminal outside VS Code needs the plugin.

**As a plugin** from this repository's marketplace: `/plugin marketplace add` with the
repository's path or URL, then `/plugin install hitm@hitm`. The `hitm` plugin holds
every tool in `tools/` (`places`, `terms`, `dec`) with their skills and hooks; the skill is
`/hitm:terms`, and its SessionStart hook makes the `~/.local/bin/terms` link. If you
installed the `terms` plugin of earlier versions, uninstall it first. By hand: link
`tools/skills/terms` into `~/.claude/skills/terms` and `tools/terms/scripts/terms`
into `~/.local/bin/`; the hooks then need registering in `settings.json` as
`tools/hooks/hooks.json` has them, with the plugin's folder in place of
`${CLAUDE_PLUGIN_ROOT}`.

**On its own**, as in CI, `terms` installs with pip from this repository's git URL at
a release tag; `places` comes with it as a dependency, from its own tag, and Pygments
with `places`:

```bash
pip install "git+https://github.com/Beaglefoot/hitm-ide.git@terms-v1.1.0#subdirectory=tools/terms"
```

The repository is private, so a CI job outside it needs a token that can read it, in
the URL. In CI run the check with `-n`, which records nothing: without it, `terms
check` writes the places it found into the term list. It needs the list committed
(`terms share`), and exits 1 when a file has a retired word:

```bash
git ls-files -z '*.md' | xargs -0 terms check -n
```

**A release** is a version in `pyproject.toml`, tagged `terms-v<version>`. Its
dependency names the `places-v<version>` tag of the version `tools/places/` holds (the
tests check it), so that tag must exist first.

Tests (the CLI in temp projects, sightings, the prose check, project resolution and
the git exclude, the status line, both hooks, the skill's shell block, the packaging):
`uvx pytest tools/terms/scripts -q`, which `npm test` runs. `npm run typecheck` runs
ruff over `tools/` with `tools/ruff.toml`. On GitHub both run on every push that
touches `tools/` or `.claude-plugin/` (`.github/workflows/tools.yml`).
