# Developing HITM

How to build and run HITM from this repository, how the code fits together, the
checks, and how a release is made. What the extension does is in
[README.md](README.md); what is built and what is next in [PLAN.md](PLAN.md); how each
part should work in [DESIGN.md](DESIGN.md).

## Run it

```bash
npm install && npm run build
```

The build copies the `terms` and `dec` tools into `dist/bin`; they need Python 3.9 or later.
Then press F5 in VS Code (the "Run extension" configuration), and in the new window
run **HITM: Open conversation** from the command palette. The window opens this
repository through `.vscode/dev.code-workspace`, since VS Code will not open the
folder itself in a second window. **HITM: New conversation**
starts a fresh session with its own ledger.

## In another editor

The terms server needs nothing from VS Code. An editor that runs language servers
(Zed, say) can start it for Markdown with `node dist/termsServer.cjs --stdio` from a
build, which runs the `terms` and `places` it finds in `dist/bin` beside it. It gets
what any language client asks for: the term list's words as hover cards (plain
Markdown), go to definition and find references, diagnostics on retired words with
their quick fixes, hints on near matches, colours by semantic token, and the cards of
document references, tickets and file paths. VS Code's client asks for more, which
the server offers only to it: the cards drawn with chips, colours in code comments,
term rename, places in conversations and the CodeLens on an ADR.
`test/editorNeutral.test.ts` keeps it so: the server and `src/core/` import nothing
from VS Code, and the server answers a plain client.

The conversation panel, the sidebar and the outline are VS Code's. Another editor
would show Claude in its own agent panel, with the `hitm` plugin's tools, hooks and
skills (`tools/`) for the terms and the ledger; that is P108.

## How it fits together

- `src/core/session.ts` holds one Claude session through the Agent SDK, in
  streaming-input mode. It loads your user, project and local settings, so CLAUDE.md,
  hooks, skills, `dec` and `terms` work as in the CLI. The session id is chosen up
  front, so the ledger's location is known before the first reply.
- `src/core/claudeCode.ts` finds the `claude` the SDK runs (`hitm.claudePath`, else
  `PATH`) and refuses one older than the version the SDK was built for, or of another
  major version, with what to do; `sdkQuery()` in `session.ts` passes it to every query.
- `src/core/stream.ts` turns the SDK's text deltas into finished paragraphs, so a
  reply grows a paragraph at a time under one entry id; the page adds only the new
  paragraphs, and the panels save the reply as it grows.
- `src/core/activity.ts` tracks what a session has going on (thinking, tool calls,
  background tasks) for the thinking row and the activity spinner.
- `src/core/prompt.ts` is appended to Claude Code's system prompt and teaches the
  reference markup.
- `src/core/markup.ts` turns a reply's markdown into HTML with references marked. It
  runs in the webview and in tests.
- `src/core/diagram.ts` carries references in a Mermaid diagram's labels through
  Mermaid: each goes in as its label between invisible marks, and the page wraps the
  marked text in a reference once the diagram is drawn.
- `src/core/snapshot.ts` reads and watches the term list and the ledger.
- `src/core/documents.ts` reads a Markdown file into its document references
  (headings, numbered items, a decision file as one item) and resolves what a reference
  names, in the extension and the page. `src/core/documentStore.ts` finds the project's Markdown files,
  however many, rereads the ones that changed and watches the folder; it keeps each
  file's items in `.claude/hitm/documents.json` (which git is told to leave out), so a
  window opening again reads only the files changed since, and after a change only
  the files the watcher names; `src/documents.ts` holds the items for the
  window, tells the panels when they change, and runs `dec index` when the decision
  files do.
- `src/termIndex.ts` runs `places index` when the panel opens a project and when its
  files or term list change; `src/core/termIndex.ts` runs the tool and reads back
  the glossary conflicts the index keeps. A term rename holds it back until the
  term list is renamed too (`hold`). `src/glossaryConflicts.ts` shows them as
  diagnostics on `GLOSSARY.md`, with quick fixes that run
  `terms glossary sync --take`.
- `src/termsServer.ts` is the terms language server, run by Node over stdio
  (`dist/termsServer.cjs`) and free of VS Code: hover, go to definition and find
  references for term words in Markdown, diagnostics on retired words and hints
  on near matches, with quick fixes (replace; not this idea here and retire it too,
  which run `terms rm` and `terms alias` as the server's own commands; count here
  again, on a place a not-here mark took out, which runs `terms reopen`).
  `src/core/termMatch.ts` finds the words as the `terms` tool does, leaving out the
  places marked "not this idea here" in the term list (`terms rm N @ path:line`),
  and writes the card; `src/core/nearMatch.ts` finds near matches in what is left,
  by stem (`@orama/stemmers`) and by edit distance. An inflection of a term or an
  open word gets the word's card; `terms` counts inflections with the same
  stemmers, rewritten in Python, and both test them against
  `tools/terms/scripts/stems.json`. The
  server also gives hover cards and go to definition for the other references a
  Markdown file cites (document references, tickets and issues, file paths): it
  reads the folder's document items with `src/core/documentStore.ts`, finds the
  references with `DocumentReferences` in `src/core/markup.ts`, as the panel does,
  and reads ticket records from `.claude/tickets/`; it sends them as semantic
  tokens and links tickets to their trackers. In code it reads the same references
  in the comments `terms comments --serve` gives (`src/core/commentReader.ts`):
  Pygments' lexer for the file's name finds them, so the server and `terms` read the
  same comments; in a file it has none for, only the decisions cited
  (`citedDecisions` in `src/core/markup.ts`).
  Find references (P40) reads the `places` index with `src/core/indexPlaces.ts`: a
  term's words, or the ADR, ticket or document item under the cursor (or defined on
  its line, such as an ADR's title), in files, an open file by its text now, then in
  conversations, each place a location in a read-only view of its transcript that
  `places view` writes (`hitm-transcript:` URIs, served by the client's content
  provider through `hitm/transcriptView`); a ticket's citations in sessions whose
  transcripts are gone come from its record's quotes. An opened view closes again and
  `src/sessions.ts` shows the panel at its message (`hitm/transcriptMessage`). F12 on a
  ticket opens its record; an ADR file gets a lens counting its places in code; the
  panel's cards ask `hitm/ref` and `hitm/term`. VS Code's client says it shows views
  (`transcriptViews`) and names the lens's command; another editor gets places in files.
  Term words count in those comments too, read as Markdown, and
  `src/core/codeNames.ts` splits the code names in them (`hoverCard`, `pop_up`)
  into words and matches them, as `terms` does with a Python port that both test
  against `tools/terms/scripts/names.json`; a retired word in one gets Replace in the name's
  style (`renamed`), and a not-here mark on one names the whole code name; the
  server gives `terms rm` the file's text, and the tool reads its comments too.
  It registers its semantic tokens for Markdown alone, so a language's own colours
  stay, and answers `hitm/codeTokens` with the places of a code file's references
  and term words, which the client draws as decorations. `src/termsClient.ts` starts the
  server for every file and the commit message box, draws every card as the panel's
  (`src/core/hoverCard.ts`), draws the reference tokens as decorations in the
  theme's link and error colours and term words in code in the term colours,
  adds Rename on a retired word in a code name (the language's own rename, then
  the comments it left, found with `namePlaces`), and puts a term's code names on
  its card and in find references: `src/codeNames.ts` asks the language servers'
  workspace symbols for its words, keeps the declarations in the project's own
  files whose names hold one (`codeNameHit`), and keeps the answer until a file
  changes on disk; a hover waits for it a moment, and the panel's cards ask for it with
  a `codeNames` message and are drawn again when it comes. It renames a term (P28)
  on F2 and from the card's Rename…: the server's `hitm/renameEdit` gives the
  places, written by `src/core/termRename.ts` (the term in the text's case and
  number, a code name in a comment in its style but not a word that names a file
  keeping its name (`namesKeptFile`), a diagram's `[[term]]` label), leaving ADRs
  as they are, and the files and folders named after the term (`fileMoves`, P97)
  with the paths to them in Markdown links, inline code and code fences
  (`pathEdits`) and the quoted import paths to a file that moves to a renamed
  folder (`importPathEdits`); the client adds each code name's own rename
  (`renamedName`) and the imports of each file that stays in its folder, by the
  language's own rename of an import of it (`renameImports`), moves the files last (a renamed folder's files one by one,
  removing the emptied folder after), applies all of it
  through one Refactor Preview (every edit marked `needsConfirmation`, which
  alone opens it; `tickPreview` then ticks each group but the other forms with
  the preview's own commands), then `hitm/renamed` runs `terms rename`. Before
  asking for code names, `wakeLanguages` (`src/codeNames.ts`) starts the
  language extensions of the project's kinds of file. Each step goes to the HITM
  terms output, prefixed `[rename]`. The
  server offers rename only to a client that says it renames terms. It runs a ticket card's buttons with the window's
  `Tickets` (`src/tickets.ts`), and binds F12 to open a ticket in the browser, else
  go to the definition. It also offers decisions in the commit
  message box and links `ADR id` in the terminal, from the server's
  `hitm/decisions` request.
- `src/theme.ts` finds the active colour theme's file and says when it changes;
  `src/core/theme.ts` reads it (includes, customizations), and
  `src/core/highlight.ts` colours fences with it through Shiki, in the webview. The
  conversation panel's script is built as an ES module split into chunks (`dist/chunks/`), so
  each grammar, and each Mermaid diagram type, loads only when first needed.
- `src/core/commands.ts` runs `/dec` and `/terms` for the panels, and expands their
  skills for `sync`, `scan` and `promote`. `src/core/skills.ts` does the same for any other
  personal or project skill typed in a side discussion that has a shell step: it runs
  each step and sends Claude the skill's text with the output in place.
- `src/core/complete.ts` is `@` and `/` completion in the composer: what is being
  typed, matching and ranking, and what a row inserts. `src/completion.ts` keeps the
  `/` list and the models, which `offered()` in `src/core/session.ts` asks Claude Code
  for; files come from `FileResolver` in `src/core/files.ts`.
- `src/core/models.ts` says which model a session starts on, what the top bar calls
  it, and which row of the quick pick is current; `src/modelPick.ts` is the top bar's
  model for one panel and switches it with `ClaudeSession.setModel()`.
- `src/core/passage.ts` finds a side discussion's passage in the reply it was
  selected in, so the page can highlight it.
- `src/core/side.ts` holds what side discussions send: the first message, the handoff
  digest, transcripts for Bring back and Merge, token estimates, and the `dec` rewrite.
- `src/sidePanel.ts` is a side discussion's panel and its read-only session. The
  conversation it belongs to, the main one or a session open read-only, is its
  `SideOwner`.
- `src/core/toolCall.ts` finds a tool call in full, with its result, in a transcript;
  `src/toolCalls.ts` answers the page when a row is expanded, from the running
  session's recent calls (`ClaudeSession.toolCall()`) or from the transcripts.
  `src/core/diff.ts` turns an edit or a write into a diff: Claude Code's patch from
  the result, else one worked out from the input. The Agent SDK drops the patch when
  it reads a transcript back, so `withEditResults()` in `src/toolCalls.ts` reads it
  from the transcript file.
- `src/core/copy.ts` says what the copy buttons copy: a turn's replies together,
  under the last of them. The page writes the clipboard through the extension
  (`vscode.env.clipboard`), since a webview may not.
- `src/core/transcript.ts` turns a session's transcript, as the Agent SDK reads it
  back, into the panel's entries, and maps each message to the entry that shows it.
- `src/sessions.ts` is **Open session**: the picker, the read-only panel, Continue, and
  opening a session at a message, which the `vscode://` links do too
  (`src/core/links.ts`). `src/conversationSearch.ts` is **Search
  conversations**, a quick pick over `places search --json`, whose lines
  `src/core/conversationSearch.ts` reads. `src/conversations.ts` keeps the main conversation
  and the ones it replaced in global state, and the side discussions of sessions open
  read-only.
- `src/core/originArchive.ts` is the origin archive: which sessions the term list, the
  ledgers, the ADRs and the ticket records name as origins, the copy of their
  transcripts, and reading a session from Claude Code's transcript or else the copy
  (the Agent SDK reads the copy as a `sessionStore`). `src/originArchive.ts` syncs it
  when the window opens and when those files change.
- `src/panel.ts` is the main webview panel, and owns the side discussions' state: permission dialogs, AskUserQuestion as quick
  picks, opening files and links, and history kept per project folder in global
  state, so it survives restarts even in a window with no folder open.
- `webview/` is the page: entries, hover cards, diagrams, the composer.
- `src/core/answer.ts` turns an answer typed in a decision's hover card into its
  `/dec` line.
- `src/core/lists.ts` sorts the sidebar's rows; `src/sidebarView.ts` hosts the sidebar
  page (`webview/sidebar.ts`) and runs its buttons through the panel it lists.
  `src/listed.ts` tracks which conversation that is, for the outline too: the last
  active panel, the main one or a session open read-only.
- `src/core/outline.ts` builds the outline (turns, phases, what each turn brought
  in) and the prompt that labels turns; `src/panel.ts` labels finished turns, and
  `src/outlineView.ts` hosts the outline page (`webview/outline.ts`) and its quick
  pick. `webview/rows.ts` has the rows and cards both list pages share.
- `webview/cards.ts` and `webview/ticketCard.ts` write the hover cards, and
  `webview/hover.ts` shows them and handles their buttons, for every page.
- `src/core/tickets.ts` is the ticket record: its file format, merging a tracker read
  with stubs for linked tickets, citations, and the graph. `src/core/ticketStore.ts`
  reads and writes the files, `src/core/ticketFetch.ts` asks the tracker through the
  Agent SDK, and `src/tickets.ts` ties them together for the window.
  `src/core/issues.ts` reads GitHub and GitLab references and the CLIs' answers;
  `src/core/issueFetch.ts` runs `git`, `gh` and `glab`.
- `src/ticketGraph.ts` and `webview/graph.ts` are the ticket graph panel;
  `webview/ticketCard.ts` is the ticket card both pages show.
- `tools/` holds the command-line tools HITM is built on, one folder each, developed
  and released here, and is itself one Claude Code plugin, `hitm`: its manifest, the
  tools' skills (`tools/skills/`) and their hooks (`tools/hooks/hooks.json`). No
  marketplace lists it: `build.mjs` copies it into `dist/plugin`, and the panel loads
  that copy into its own sessions (`src/core/session.ts`), turning off any copy of
  `dec` or `terms` installed for the user there. `tools/places` keeps
  the project's index, `tools/terms` is the `terms` tool with the index's terms
  provider, and `tools/dec` the `dec` tool
  ([tools/places/README.md](tools/places/README.md),
  [tools/terms/README.md](tools/terms/README.md),
  [tools/dec/README.md](tools/dec/README.md)). The Python is linted by
  `tools/ruff.toml`. `build.mjs` copies the scripts, their modules and the Pygments
  wheel `places` reads comments with into `dist/bin`, and `binary()` in
  `src/core/commands.ts` always runs those copies. The same folder goes first on PATH in the panel's Claude sessions
  (`src/core/session.ts`) and in VS Code's terminals (`src/bundledTools.ts`, which
  also says once when `python3` is missing or too old). Each tool's `pyproject.toml`
  makes it a package pip installs from a `places-v…`, `terms-v…` or `dec-v…` tag, for
  CI; `terms` needs `places` and names its tag.

## Release

```bash
npm run package
```

builds, then packs the VSIX into `build/vsix/`. One VSIX serves every platform, since
the panel runs the Claude Code installed on the user's machine. `release/package.mjs`
stages it in `build/vsix/stage`: `dist/` without source maps, `media/`, `README.md`,
`CHANGELOG.md` and `THIRD-PARTY-NOTICES.md`, which the build writes from the bundles'
metafiles (`release/notices.mjs`). The Agent SDK, the one package left unbundled, goes
into `dist/node_modules`, because `vsce`, packing with `--no-dependencies`, leaves out
a root `node_modules`.

To release, set the version in `package.json`, add its section to `CHANGELOG.md`, and
push a `v<version>` tag: `.github/workflows/release.yml` runs the checks, packs the
VSIX and attaches it to a GitHub Release with that section as its notes.

The extension's icon, `media/hitm.png`, is drawn from `media/hitm-icon.svg` with
`rsvg-convert -w 128 -h 128 media/hitm-icon.svg -o media/hitm.png`; the activity
bar's, `media/hitm.svg`, is the same drawing as a glyph.

## Checks

```bash
npm run typecheck && npm test
```

Both also check the Python tools in `tools/` (ruff, and pytest for `tools/places`,
`tools/terms` and `tools/dec`), run through `uvx` at pinned versions, so they need
[uv](https://docs.astral.sh/uv/). On GitHub, `.github/workflows/tools.yml` runs the
tools' part (ruff and pytest) on
every push that touches `tools/`; `.github/workflows/release.yml` runs all of
them on a release tag, before it packs.

What only a person can check (a card, a colour, a panel redrawn), try in the dev
window. `/manual-test [P93]` has Claude run the checks above, make the test files
the case needs, build, and start the dev window with the files and past sessions
to test already open (`.claude/manual-test.json`, which a development build reads;
the window reloads when Claude rewrites it after a fix). Its guide leaves you only
looking and clicking. Claude makes the changes the guide asks for when you say so,
and closes the window and deletes its test files when you are done
(`.claude/skills/manual-test/SKILL.md`, `src/manualTest.ts`).
