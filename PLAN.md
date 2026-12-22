# Plan

Ease the load on the person in the middle: one VS Code window where terms,
decisions, tickets, files and diagrams are symbols with hover cards and links.
What to build, by topic. How each part should work, and the decisions behind it,
are in [DESIGN.md](DESIGN.md) under the same heading.

Each item has an ID (P1, P2, ...) to cite it by. IDs run in one sequence across
the file: a new item takes the next free number wherever it goes, and a number is
never reused, even when its item is dropped.

An open item that cannot start before others are done names them at its end:
`(needs: P26, P39)`. It is ready once every item it needs is checked off. Only
direct needs are listed; the list stays after the item is done.

## [Conversation panel](DESIGN.md#conversation-panel)

- [x] P1: Panel talking to Claude through the Agent SDK, with your settings and hooks
- [x] P2: Markdown replies; hover cards for terms, decisions, tickets and files
- [x] P3: File links only for files that exist, dotfiles included
- [x] P4: Your messages numbered M1, M2, ...; `[[M2]]` scrolls to the message
- [x] P5: Permission dialogs; Claude's questions as quick picks
- [x] P6: History kept per project folder
- [x] P7: `/dec` and `/terms` run in the panel, against the main ledger in side discussions
- [x] P8: In replies, mark terms only where Claude cites them; spelling matches only in your messages ([references](DESIGN.md#references-in-text))
- [x] P9: Answer a decision from its hover card, not with `/dec N` ([panel](DESIGN.md#conversation-panel))
- [x] P10: Sidebar lists: open decisions, terms, tickets; answer, settle and fetch from them
- [x] P11: Replies appear a finished paragraph at a time, not word by word ([panel](DESIGN.md#conversation-panel))
- [x] P12: Mark references to missing items (`[[M9]]`, `[[D42]]`) as errors, in red ([references](DESIGN.md#references-in-text))
- [x] P13: Outline of the conversation: phases of work, and the decisions, terms and tickets each message brought in ([outline](DESIGN.md#outline))
- [x] P14: Open an existing session, CLI ones included, at a message ([index](DESIGN.md#index-and-navigation))
- [x] P70: The sidebar and the outline follow the conversation whose panel was last active: the main one or a session open read-only ([panel](DESIGN.md#conversation-panel), [outline](DESIGN.md#outline))
- [x] P96: The Lists sidebar follows the tab with focus: a file's tab shows what the file holds instead of the conversation's lists: the ADRs, terms (Open and Settled, retired words first, flagged), document references and tickets (Mentioned and Unmentioned), each counted; a click goes to the first place ([sidebar](DESIGN.md#conversation-panel))
- [x] P53: Thinking indicator in the conversation, shown while Claude thinks
- [x] P54: In the composer, `@` completes files and other references; `/` completes skills and commands ([panel](DESIGN.md#conversation-panel))
- [x] P72: References in the composer show as references while typed, coloured behind the text; `@dir/` links show the folder in the Explorer ([panel](DESIGN.md#conversation-panel))
- [x] P55: Commands Claude runs expand to show the full command, its description and output, for review; failed ones in red ([panel](DESIGN.md#conversation-panel))
- [x] P73: Edits and writes expand as diffs, not as their input in plain text ([panel](DESIGN.md#conversation-panel))
- [x] P56: Activity spinner in the top bar: counts thinking, tool calls and background tasks; hover card lists them, Stop for background tasks
- [x] P86: The composer takes the focus whenever a conversation panel or a side discussion comes to the front, unless a click inside it did ([panel](DESIGN.md#conversation-panel))
- [x] P57: Up and Down in the composer step through what you sent, like a shell
- [x] P58: Claude Code's prompt suggestions in the empty composer; Tab takes one
- [x] P63: Code fences tagged with a language are coloured with the editor's own colour theme
- [x] P64: Your messages show as a band across the full width of the panel, as in Claude Code
- [x] P65: Ctrl+C stops Claude while it works, Esc too from the composer; a selection still copies
- [x] P66: Copy buttons: your messages; replies as Markdown or plain text; code fences ([panel](DESIGN.md#conversation-panel))
- [x] P69: Document references, found in the project's Markdown files with no setting: numbered items (`P13`, `[[P13]]`) and headings (`[[DESIGN#outline]]`, `DESIGN.md#outline`), with hover cards that open the file at the line. P30, P32 and P68 build on it ([references](DESIGN.md#references-in-text))
- [x] P78: A plan item's hover card lists what it needs (`(needs: P26, P39)`), each by its text and whether it is done, and says when the item is ready ([references](DESIGN.md#references-in-text))
- [x] P75: The model in use (from the session's `init`) at the right end of the top bar, the spinner to its left; click to switch it for this conversation. Side discussions show their own ([panel](DESIGN.md#conversation-panel))
- [x] P116: Cmd+F finds text in the conversation panel, side discussions and sessions open read-only, with VS Code's own find widget; a folded tool call's text is found once it is opened ([panel](DESIGN.md#conversation-panel))
- [x] P117: Start a new conversation from the panel: `/clear` (or `/reset`, `/new`) does what **New conversation** does, and a **+** button in the panel's title bar runs it; in a side discussion `/clear` says it belongs to the main conversation ([panel](DESIGN.md#conversation-panel))
- [x] P118: A slash command Claude Code shows only in its terminal UI (`/mcp`, `/permissions`, `/plugin`, …, found from its answer) opens in a VS Code terminal as `claude "/mcp"`, a session of its own, and the conversation says so; `/resume` opens Open session ([panel](DESIGN.md#conversation-panel))

## [Side discussions](DESIGN.md#side-discussions)

- [x] P15: Select text in a reply and discuss it in a second panel; the main discussion stays put
- [x] P16: Context from a fork of the main session, or a light handoff, chosen in settings
- [x] P17: Read-only: no file edits; commands other than `dec` and `terms` need your approval
- [x] P18: Decisions go to the main session's ledger
- [x] P19: Bring back: a summary you can edit rides with your next main message
- [x] P20: Merge: the whole side discussion joins the main one and closes
- [x] P21: Cost hints in tokens on Discuss, Bring back and Merge
- [x] P22: `[[S1]]` references with hover cards; a marker in the main discussion
- [x] P23: Skills that start with a shell step work in side discussions: the panel runs the step (personal and project skills)
- [x] P71: Side discussions in the sidebar (a section, `[[S1]]` cards, click opens it) and in the outline (under the message where each started; click scrolls to the passage) ([sidebar](DESIGN.md#conversation-panel), [outline](DESIGN.md#outline))
- [x] P101: A side discussion numbers its own messages: each shows a badge **S1.M1**, Claude gets them as `[S1.M2] text` (the first, S1.M1, by the side prompt), and `[[S1.M3]]` is a reference in every panel, with a card, that opens the side discussion at that message; `[[M7]]` in a side panel is the main conversation's M7 ([side discussions](DESIGN.md#side-discussions))

## [Terms](DESIGN.md#terms)

- [x] P25: Your sent messages: underline retired words, hint near matches, with the terms server's matcher; open entries' words marked too; Retire it too from a hint's card ([terms](DESIGN.md#terms))
- [x] P82: An inflected word (`hover cards`) gets its word's hover card and colour, with stemming in `terms` too, so `terms where` agrees ([terms](DESIGN.md#terms))
- [x] P83: The panel colours term words as the editor does: teal terms, amber retired words, purple open words, from the same settings; hints with a dotted underline across the match, in the editor too; a term's status in the same colours on cards, in the sidebar and the outline; term words found by spelling in replies too; inline code left as code; cards worded as the editor's hover, with the place count ([terms](DESIGN.md#terms))
- [x] P81: `terms` bundled with the extension, and installable on its own so CI can run `terms check`: its source is in `tools/terms`; the extension always runs its own copy from `dist/bin` and puts it first on PATH in the panel's sessions and VS Code's terminals; CI installs it with pip from a `terms-v…` tag ([tools/terms](tools/terms/README.md))
- [x] P100: CI for `terms`: its tests and ruff on GitHub, on every push that touches `tools/` (needs: P81)
- [x] P107: The `hitm` plugin reaches the panel's sessions only: the build copies `tools/` into `dist/plugin`, the panel loads it into each session it starts and turns off the user's own `dec` and `terms` plugins there; no marketplace lists it, and its hooks link nothing into the home folder ([terms](DESIGN.md#terms))
- [x] P99: `dec` moved into `tools/dec` as `terms` was, and bundled with the extension the same way: developed and released here, agent-skills syncs its copy; the extension always runs its own copy from `dist/bin`, first on PATH with `terms`; CI installs it with pip from a `dec-v…` tag (needs: P81) ([tools/dec](tools/dec/README.md))
- [x] P26: Terms language server: hover, go to definition, find references for term words in Markdown prose ([terms](DESIGN.md#terms))
- [x] P79: Colour term words in Markdown by kind (term, retired word, open entry), as semantic tokens from the terms server ([terms](DESIGN.md#terms))
- [x] P27: Diagnostics on retired words with quick fixes: replace, not this idea here ([terms](DESIGN.md#terms))
- [x] P80: Near-match hints in Markdown from the terms server: inflections of retired words by stem, typos of any word by edit distance; replace, retire it too, not this idea here ([terms](DESIGN.md#terms))
- [x] P92: Take back a not-here mark from the editor: Count here again on Cmd+. on the place it covers ([terms](DESIGN.md#terms))
- [x] P28: Rename a term across docs, comments, diagrams and code names in one step; code names through each language's own rename, in one Refactor Preview where each can be unticked (needs: P26, P93) ([terms](DESIGN.md#terms))
- [x] P97: A term rename also renames the files and folders whose name holds the term, in the name's own style (`src/hoverCard.ts` → `src/infoCard.ts`, `hover-card/` → `info-card/`), in their own group of the preview, ticked; a file's imports follow by the language's own rename of an import of it, in the same preview, and the quoted import paths to a file that moves to a renamed folder are written by HITM; Markdown links and paths in inline code and code fences to them are rewritten; a file whose new name is taken keeps its name, said in a modal before the preview, where the rename can be cancelled; ADRs are left as they are, names and text, and get no retired-word diagnostics (needs: P28) ([terms](DESIGN.md#terms))
- [x] P98: A term rename writes the article before the term to suit the new one (`a hover card` → `an info card`), in English, by sound (`a user`, `an MCP`), on its line or ending the line before, in the same edit as the place (needs: P28) ([terms](DESIGN.md#terms))
- [x] P93: Code names with term words, found through the language servers' workspace symbols (VS Code only): a Code names list on the card and in find references, outside the count `terms where` gives (needs: P29) ([terms](DESIGN.md#terms))
- [x] P29: Term words in code comments, code names in them split (`hoverCard`, `hover_card`): cards, colours and diagnostics; a retired word in a name gets Replace in the name's style and, in VS Code, Rename through the language's own rename; Not this idea here names the term ([terms](DESIGN.md#terms))
- [x] P91: `terms index`, `terms where` and `terms check` read code comments and split code names as the server does, so find references and the card's count include code, and `terms N` finds a mark on a line that also holds code; comments come from `terms comments` (Pygments, bundled), which the server asks too; the index leaves out vendored and generated code ([terms](DESIGN.md#terms))
- [x] P94: A file name several lexers claim (`.fs`: F# or Forth): `linguist-language` in `.gitattributes` decides, else the editor's language, else Pygments' guess; the server asks with a notification and a diagnostic on the file whose quick fixes answer, and `terms language` saves the answer; `terms index` lists the names it guessed (needs: P91) ([terms](DESIGN.md#terms))
- [x] P30: `.claude/terms.json` keyed by term, in git once `terms share` opts in; T numbers and sightings in an untracked local file ([terms](DESIGN.md#terms))
- [x] P31: The glossary sync that creates `GLOSSARY.md`, or analyze adopting one, has `CLAUDE.md` import it and points an existing `AGENTS.md` at it; later syncs leave both alone ([terms](DESIGN.md#terms))
- [x] P74: Propose term on a word or short phrase selected in a message, in any panel, beside Discuss: asks the idea, then the term (the word, or another typed, which joins the entry), and runs `terms propose`; Claude hears of it with the next message ([terms](DESIGN.md#terms))
- [x] P76: `terms glossary analyze`: a model writes a two-way template for `GLOSSARY.md`, accepted when it reproduces the file; `terms glossary sync` keeps `terms.json` and the glossary in step both ways, with a base per term and conflicts asked; its sections are document references (P69) ([terms](DESIGN.md#terms))

## [Decisions](DESIGN.md#decisions)

- [x] P32: Lasting decisions in `docs/decisions/`, named by timestamp, with an index `dec index` writes; a document reference kind read by whole files, `[[adr:id]]` and `ADR id` (P69) ([decisions](DESIGN.md#decisions))
- [x] P87: An ADRs section in the Lists sidebar: the ones the conversation cites, then the rest folded; a cited one's card has Go to ([sidebar](DESIGN.md#conversation-panel))
- [x] P33: Decisions are open, decided, then promoted: `dec promote N` writes a decided row as an ADR (Claude writes the text, `--replaces` marks the old one); Promote to ADR on decided cards, a promoted one linking its ADR; `/dec sync` names the ones not promoted ([decisions](DESIGN.md#decisions))
- [x] P34: `dec promote` has `CLAUDE.md` import the index, and points an existing `AGENTS.md` at it; `dec index` leaves both alone ([decisions](DESIGN.md#decisions))
- [x] P35: The Decided items of DESIGN.md that are decisions moved into ADRs (60, from 113 items), each cited from its section as `ADR id: title`; the details stay in DESIGN.md ([decisions](DESIGN.md#decisions))
- [x] P36: Decisions cited in code and commit messages: hover cards and F12 on `ADR id` and `[[adr:id]]` in any file (Markdown had them with P32); coloured as in Markdown; decisions offered in the commit message box; `ADR id` in the terminal links its file ([decisions](DESIGN.md#decisions))
- ~~P88: A CodeLens from git blame: lines whose last commit cites a decision, though the code does not ("why is this line like that?")~~ Dropped: Claude writes most code and can cite the decision in a comment there ([why](DESIGN.md#decisions))
- [x] P90: Claude cites the ADR it carries out in a code comment where the code carries it out, so the code says why it is like that: the `dec` plugin's session rule, in a checkout with ADRs ([decisions](DESIGN.md#decisions))
- ~~P37: Decisions as comment threads on lines~~ Dropped: open decisions are the ledger's rows, and a settled one is cited in a comment at the line it shapes ([why](DESIGN.md#decisions))
- [x] P104: `dec promote N --amends ID` appends a decided row to an ADR whose title it leaves true, under `## Amended <date>` with its origin, the text above left as written; the `/dec promote` skill amends where the title holds and replaces where it does not ([decisions](DESIGN.md#decisions))
- [x] P106: Fold the ADRs that only changed a detail of an earlier one into it as amendments (19 of them, the index 170 to 151 lines), their citations pointed at the earlier id; the origin archive keeps the transcripts amendments name ([decisions](DESIGN.md#decisions))

## [Index and navigation](DESIGN.md#index-and-navigation)

- [x] P38: Background indexer for the repo, incremental: `terms index` and `terms where` in the `terms` tool, over the project's Markdown; the editor runs it when files change, it runs `terms glossary sync` when the glossary changes, and the conflicts it leaves show as diagnostics with quick fixes (P76) ([index](DESIGN.md#index-and-navigation))
- [x] P102: One indexer with providers: the reading of files and transcripts, the cache and the incremental runs move out of `terms` into a Python tool of their own, with its cache in `.claude/hitm/index.json`, and term words become its terms provider, with the same results as `terms index` and `terms where` give today; the tools ship as one `hitm` plugin over `tools/` ([index](DESIGN.md#index-and-navigation))
- [x] P105: The editor keeps the index, and the glossary's conflicts, current from the window's start in a project with a term list, not only once a panel opens it ([index](DESIGN.md#index-and-navigation))
- [x] P103: The references provider: where decisions, tickets and issues, and document items are cited, in files and in conversations, by the reference rules ported to Python, recording every ticket-shaped and item-shaped word for the reader to judge by its prefixes and the items defined, with a file of test cases both the Python and the TypeScript tests run (needs: P102) ([index](DESIGN.md#index-and-navigation))
- [x] P77: Document references at repo scale: the Markdown reader (`src/core/documentStore.ts`, P69) reads every Markdown file, no 2000-file cap, keeps their items in `.claude/hitm/documents.json` for the extension and the terms server, and after a change reads only the files the watcher names; where each item is cited comes with P103 ([index](DESIGN.md#index-and-navigation))
- [x] P39: Index the project's transcripts: the user's messages and Claude's replies, in `terms index` beside the files, from the transcripts Claude Code still keeps; places only, no text, each transcript read on from where the last run stopped; `terms where` lists them after the files, with the line read back from the transcript ([index](DESIGN.md#index-and-navigation))
- [x] P40: Go to definition, peek and find references (Files, Conversations) for terms, decisions, tickets and document items: places in conversations in a read-only view of the transcript (`places view`) that opens the panel at the message, and a ticket's citations whose transcripts are gone by its record's quotes; F12 on a ticket opens its record; a CodeLens on an ADR counts its places in code; decision, item and ticket cards in the panel get the buttons and keys terms have, and Find references on the editor's cards (needs: P26, P32, P39, P102, P103) ([index](DESIGN.md#index-and-navigation))
- [x] P85: The editor's hover card in VS Code drawn as the panel's card: status pill, lines, and chips for Go to definition, Find references, Settle… and Retire it too; pills with a tinted fill in both ([terms](DESIGN.md#terms))
- [x] P84: Go to definition and Find references for a term in the conversation panel, sidebar and outline, and for near matches there and in documents: card buttons, F12 and Shift+F12, answered by the terms server as in a document; files only until P39 ([index](DESIGN.md#index-and-navigation))
- [x] P41: Go to origin: `terms propose` and `dec N` record the session and the newest user message with a gist (Claude's last sentence before a short one), `dec promote` writes them into the ADR; a Go to origin button on the cards of terms, decisions, ADRs and tickets (first citation), and a command for the editor's cursor, open the session there under a band naming the item, or show the gist without the transcript; an old ADR finds its `dec N` in the transcript, and a card without an origin says so ([index](DESIGN.md#index-and-navigation))
- [x] P42: `vscode://` links to a message, copied from a link button on each of the user's messages and opened as P14 opens a session; Discuss from a session open read-only forks it where the passage's turn ends, the side discussion and its decisions that session's, Bring back and Merge waiting for Continue ([index](DESIGN.md#index-and-navigation))
- [x] P43: Archive origin transcripts so cleanup does not break their links: each session the term list, a ledger's decided rows, an ADR or a ticket's first citation names is copied to `~/.claude/hitm/transcripts/<project>/`, again while Claude Code's is newer, and dropped once nothing names it; Go to origin, Open session (marked archived) and Continue read the copy ([index](DESIGN.md#index-and-navigation))
- [x] P44: Shared "not this idea here" marks in the term list: `terms rm N @ path:line` marks one place, known by the words around it; check, the index, `terms where` and the terms server leave it out ([index](DESIGN.md#index-and-navigation))
- [x] P67: Search conversations by free text: `places search` reads the project's transcripts as it searches, keeping nothing, and lists each message that holds the text as the index numbers it (`cdf890cd M4 (you)`, S1.M2 in a side discussion) with its line; **Search conversations…** shows them in a quick pick as they are found, and a result opens the panel at its message (needs: P39) ([index](DESIGN.md#index-and-navigation))
- [x] P89: References in code comments get the cards, colours and F12 they have in Markdown (decisions, tickets and issues, files, plan items and headings; not term words), from each language's comment syntax; a commit message read whole ([decisions](DESIGN.md#decisions))
- [x] P68: Hover cards in Markdown files on tickets, file paths and document references, from the terms server, drawn as the panel's cards and coloured as the panel colours them; F12 and Ctrl+click open document references and file paths, and a ticket's page in the browser. Decisions come with P36 ([index](DESIGN.md#index-and-navigation))

## [Tickets](DESIGN.md#tickets)

- [x] P45: Fetch ticket title, status and a gist for hover cards, through the tracker's MCP tools
- [x] P46: Ticket records in `.claude/tickets/`, so cards work offline
- [x] P59: Keep the tracker's links; linked tickets get stub records from their neighbour
- [x] P60: Ticket graph: a ticket's links two hops out, Expand on a stub
- [x] P61: GitHub issues through `gh` and GitLab issues through `glab`, with reference forms for them
- [x] P62: List an epic's children on request (the tracker does not return them with the epic)

## [Diagrams](DESIGN.md#diagrams)

- [x] P47: Mermaid fences drawn fitted to the panel; a wide one at full size on a click
- [x] P48: Mermaid boxes bound to terms by `[[term]]` in the label get hover cards (renames update them with P28)
- ~~P49: Open `.mmd` files as rendered, editable diagrams~~ Dropped: Mermaid extensions already draw them ([why](DESIGN.md#diagrams))

## [Knowledge state](DESIGN.md#knowledge-state)

- [ ] P50: Track assumptions as items, and show what depends on each
- [ ] P51: Bring `/brief` pages into the panel

## [Portability](DESIGN.md#portability)

- [x] P52: The terms server and `src/core/` stay usable without VS Code, checked by tests: neither imports it, and the server answers a plain LSP client with no HITM options (hover, go to definition, diagnostics, quick fixes); the panel page is VS Code's (needs: P26) ([portability](DESIGN.md#portability))
- [ ] P108: Zed: an extension that starts the terms server for Markdown, and a way to install the `hitm` plugin into Claude Code outside the panel, so Zed's agent panel gets the terms and the ledger (needs: P52)

## [Release](DESIGN.md#release)

- [x] P109: The manifest for a release: a publisher, a 128px icon, the repository, a CHANGELOG; the `hitm` plugin's author a person, not a team ([release](DESIGN.md#release))
- [x] P110: One VSIX for every platform from `npm run package`: the Agent SDK under `dist/node_modules`, and no other `node_modules`; the panel runs the Claude Code installed on the machine (`hitm.claudePath`, else `PATH`), and says what to do when there is none, or its version is older than the SDK's or of another major version (needs: P109) ([release](DESIGN.md#release))
- [x] P111: `THIRD-PARTY-NOTICES.md` in the VSIX, written by the build from the bundles' metafiles, with the SDK, Pygments and the stemmers' Python port, each with its source ([release](DESIGN.md#release))
- [x] P112: README.md for the extension's users, which is also its page in VS Code; how to build, run, check and release it in DEVELOPMENT.md ([release](DESIGN.md#release))
- [x] P113: Release on a `v…` tag: the checks, the VSIX, and a GitHub Release with the CHANGELOG's notes, in `.github/workflows/release.yml`; first run for v0.1.0 (needs: P110, P111) ([release](DESIGN.md#release))
- [ ] P114: Windows: launchers for `terms`, `dec` and `places`, which run by their `#!` line today, and Python found as `python` or `py` too (needs: P110)
- [x] P115: An icon designed for HITM: a hover card over a word in the term colour, as the extension's own and, as a glyph, in the activity bar (needs: P109)

## [Development](DESIGN.md#development)

- [x] P95: `/manual-test`: Claude checks what it can, makes the test files, and starts the development window with the files and sessions to test open (`.claude/manual-test.json`, reloaded when it changes, closed when the test is over); the guide leaves the user only looking and clicking ([development](DESIGN.md#development))
