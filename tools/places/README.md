# `places`: the project's index

`places` keeps one local index of where things are mentioned in a project: in its
Markdown files, in its code files' comments, and in the conversations Claude Code
keeps for it. It reads them in one pass and keeps what it finds in
`.claude/hitm/index.json`, which is added to the clone's `.git/info/exclude` and never
committed (the `.claude/terms.index.json` of earlier `terms` versions is removed).

What counts as a place is not `places`' to say but its providers': Python modules
named `places_provider_*`, found beside `places_core.py`, in the other tools' folders
beside it (`tools/*/scripts/`), or wherever Python finds modules. Each provider keeps
its own part of each file's and each conversation's record. `tools/terms` brings the
terms provider, which finds the words of the term list; `terms index` and
`terms where` read its part. The references provider, here, finds where ADRs, tickets
and issues, and document items are cited, by the rules the conversation panel reads
them with: every form as written, judged by whoever reads the index (which items
exist, the ticket prefixes, the hosts known as a forge), so the index is the same
whoever runs it. Its keys are `adr:20261221-084942`, `P13`, a heading as
`DESIGN#outline` or `DESIGN.md#outline` (its file as written), `PLT-12` and
`github.com/owner/repo#12`; `places where` takes them as they are.

It is developed and released here, in hitm-ide, and ships bundled with `terms` and
`dec`: in the extension's `dist/bin`, in the `hitm` plugin, and as a dependency of
`hitm-terms` for CI. It is never installed on its own.

- **`scripts/places`**: `places index` brings the index up to date and says what it
  holds, each provider's places in files and in conversations; `places where KEY`
  lists every place a provider recorded for KEY (a word of the term list, say), files
  first, then conversations as `aaaa1111 M4 (you): pop-up (terms): <the line>`.
  `places search TEXT` lists the messages of the project's conversations that hold
  TEXT, in any case, the session changed last first, one a line as
  `aaaa1111 M4 (you): <the line that matched>`; `--json` gives each as a JSON line
  (session, message id, label, who, line, column, text, when the transcript changed),
  printed as it is found, which the editor's **Search conversations** reads. It reads
  the transcripts each time and keeps nothing: there is no index of their text.
  `places view SESSION…` writes each session's transcript as one text, a block per
  message headed by its label (`## M7 (you)`), as JSON with each message's first
  line, so a place's line and column land on the text the index read: the editor
  shows a place in a conversation in it.
  `places comments PATH…` gives a code file's comments as JSON (the file with
  everything else blanked, at its places), `places comments --serve` answers one
  request a line for the editor's terms server, and `places language '*.fs' F#` saves
  in `.gitattributes` which lexer reads a name several lexers claim.
- **What it reads**: the files git lists, tracked or not ignored, Markdown whole and
  code (any name Pygments has a lexer for) in its comments, less what git attributes
  call vendored or generated, and files over 2 MB. Pygments is bundled as its wheel in
  `scripts/vendor/`, so nothing is installed. From the transcripts in
  `~/.claude/projects/<project>/` (under `CLAUDE_CONFIG_DIR` when set) it reads the
  user's own messages and Claude's text, numbered as the panel numbers them, never
  tool calls or their output; it keeps places only, never text.
- **What a run reads again**: a file whose size and time changed and whose hash did
  too; what a transcript added since the last run; and, for one provider, every file
  and transcript when its key changed (the inputs its rules read, such as the term
  list's words), or one file when that file's key did (its not-here marks).

## Providers

A provider module has `NAME`, `VERSION` and `reader(root, state)`, which returns a
reader for the project, or None when it has nothing to find there. A reader has:

- `key`: a string standing for the inputs its rules read across the project;
- `state`: what it keeps in the index for itself, given back as `state` next run;
- `file_key(path)`: a string standing for inputs tied to one file;
- `places(text, kind, path)`: the places in TEXT, which is a Markdown file
  (`"markdown"`), a code file's comments (`"comment"`, blanked elsewhere so lines and
  columns hold) or a message (`"message"`, PATH None); each place is
  `[line, column, text matched, key, flags…]`, lines from 1.

## Tests

`uvx pytest tools/places/scripts -q`, which `npm test` runs. The references provider
runs the cases in `scripts/references_cases.json`, which `test/citedPlaces.test.ts`
runs too against the panel's rules, so the two read references alike. The indexer's
own tests run with two providers of the tests' own: each provider's part, what a run
reads again and for which provider, transcripts, `places where`, `places search`, the old index's
removal, and the Pygments pin.
`npm run typecheck` runs ruff over `tools/` with `tools/ruff.toml`.

**A release** is a version in `pyproject.toml`, tagged `places-v<version>`, before the
`terms` release whose dependency names it.
