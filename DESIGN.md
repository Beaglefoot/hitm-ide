# Design

How HITM should work and why. [PLAN.md](PLAN.md) lists what is built and what is next.
The decisions behind it are ADRs in [docs/decisions/](docs/decisions/INDEX.md), one
file each; this file says how each part works and cites the ADRs it builds on.
Decisions are first settled in a session's ledger (`dec`), then promoted to an ADR;
the originals of the earliest are in session `cdf890cd` (`dec -s cdf890cd`).

Each section says in a paragraph how its part works, then lists under **Decided**
(settled, build on it) the ADRs it builds on, each cited as `ADR id: title`; the
details of how it works are in those ADRs. Where there is one, **Open** follows (ask
the user before building it).

## Goal

Ease the load on the person in the middle of work with Claude. Today the user holds
everything in their head: what each word means, what was decided, which ticket and
file a reply is about, how the parts connect. HITM treats these as an editor treats
code symbols:

| Code | HITM |
|---|---|
| Symbol | Term (T1), decision (D3), ticket (PLT-123), message (M2), side discussion (S1), file |
| Definition, references | A term's entry and every place its words were seen (`terms` keeps both) |
| Hover card | Short meaning, status, retired words; the decision and its answer |
| Rename | Settle or rename a term across docs, comments and diagrams in one step |
| Diagnostics, quick fixes | Retired words in text you wrote, with "replace" |
| Outline | The conversation's topics, terms and decisions |

Principles:

- **Attention is the scarce resource.** A false match costs the user more than a
  miss, so checks are layered by confidence and only exact matches interrupt.
- **Rich where the user reads, cheap where Claude writes.** Claude writes markdown
  with short references; the panel turns them into links, hover cards and diagrams.
  No HTML per reply. The same text still reads fine in a terminal.
- **One index, two front ends.** The term list and ledgers are read by the editor
  (hover, rename) and by Claude through the `terms` and `dec` tools; a rename is one
  call to the index, not Claude grepping and patching.
- **Plain files first.** Anything the team shares is a readable file in git that
  works without HITM or the `dec` and `terms` tools, and can be written by hand.
  HITM is a better view of those files, never the only way in.

## Architecture

```text
   index: .claude/terms.json (+ .local.json) · .claude/decisions/<session>.json
               ▲ read/write (dec, terms)              ▲ read, watched
Claude ◄─Agent SDK─► extension host (Node) ◄─messages─► webview: panel page
                     src/panel.ts, src/sidePanel.ts      webview/main.ts
                     src/core/* (no VS Code; tested in Node)
```

- The extension hosts Claude through the Agent SDK, loading the user's, project's
  and local settings, so CLAUDE.md, hooks, skills, `dec` and `terms` work as in the
  CLI. Claude Code's own panel cannot be extended, so we build the chat UI.
- The session id is chosen up front, so the ledger's location is known before the
  first reply.
- `src/core/` holds everything free of VS Code; the panel page is plain web code.

**Decided**
- ADR 20261208-160104: VS Code first, with the terms server and the panel page kept editor-neutral
- ADR 20261208-160105: HITM builds its own conversation panel on the Agent SDK
- ADR 20261208-160106: What the team shares is in git; session ledgers stay local

## References in text

| Form | Means |
|---|---|
| `[[T3]]` or `[[hover card]]` | Term |
| `[[D5]]`, `[[#5]]` | Decision in the current session's ledger |
| `[[M7]]` | The user's message 7; Claude cites its own reply as "the answer to [[M7]]" |
| `[[S2]]` | Side discussion 2 |
| `PLT-123` | Ticket, from `hitm.ticketPrefixes` or with a record, opened with `hitm.ticketUrl` |
| `#12`, `owner/repo#12`, `group/project!12`, a link to one | GitHub or GitLab issue, pull or merge request, on origin's host; a bare `#12` once the host confirms it (see Tickets) |
| `path:line`, `dir/file.ext`, bare `name.ext` | File, linked only when it exists |
| `@path`, `@"path with spaces"`, `@dir/` | A file or folder the message brings along, as Claude Code reads it; linked only when it exists, `@` and quotes kept. A folder link shows the folder in the Explorer |
| `P13`, `[[P13]]` | Document reference: a numbered item a Markdown file defines, such as plan item 13 in PLAN.md |
| `[[DESIGN#outline]]`, `DESIGN.md#outline`, `[text](DESIGN.md#outline)` | Document reference: a heading of a Markdown file |
| `[[adr:20261106-163402]]`, `ADR 20261106-163402` | Document reference: an ADR, a file in `docs/decisions/` (see [Decisions](#decisions)) |
| ```` ```mermaid ```` | Diagram |

Claude learns the markup from `src/core/prompt.ts`, appended to the system prompt.
Document references are found in the project's Markdown files with no setting.

**Decided**
- ADR 20261208-160107: Claude writes Markdown with short references, and the panel resolves them
- ADR 20261208-160121: Term words are found by spelling everywhere, and Claude cites a term by its name
- ADR 20261208-160122: Inline code is a mention of a word, not a use
- ADR 20261208-160133: A reference to nothing is an error, and plain forms link only where the item exists
- ADR 20261208-160140: Document references are found in the project's Markdown with no setting
- ADR 20261216-144038: Document references are read from the project's git file list, up to 2000 files of 512 KB, in the background
- ADR 20261216-144039: A heading is cited by its file's name and its anchor or text, and one no project file has is red
- ADR 20261216-144040: A document reference's card shows the item, whether it is done, and the items it needs
- ADR 20261216-144041: The markup prompt names the project's item prefixes, and ADRs only where the project has some
- ADR 20261218-134952: In the panel too, a ticket key with a record counts whatever its prefix

## Conversation panel

The panel is where the user talks with Claude. The user's messages are numbered;
Claude's replies show a finished paragraph at a time, with references as links and
hover cards, code fences coloured, and each tool call one row that expands for
review. History is kept per project folder in VS Code's global state, so it survives
restarts and windows with no folder. Permission prompts are VS Code dialogs, and
Claude's AskUserQuestion becomes quick picks. In the composer, `@` and `/` complete
references and commands, and `/dec` and `/terms` run in the panel itself. The top bar
shows what the session has going on and the model it runs on. The HITM sidebar lists
what the tab with focus is about; the conversation's outline is in the Explorer (see
[Outline](#outline)), and **Open session** opens an existing session, CLI ones
included (see [Index and navigation](#index-and-navigation)).

**Decided**
- ADR 20261216-143136: Only the user's messages are numbered, and each shows as a band across the panel
- ADR 20261208-160131: A reply shows a finished paragraph at a time
- ADR 20261208-160132: Code fences are coloured by Shiki with the editor's own theme
- ADR 20261208-160141: Copy buttons show on hover, and a reply is copied by the turn
- ADR 20261216-143143: Each of the user's messages and each code fence has its own copy button, in every panel
- ADR 20261208-160136: A tool call is one line that expands to Claude Code's own record of it
- ADR 20261216-143144: An expanded edit is a numbered diff as Claude Code draws it, and output shows whole in a box that scrolls
- ADR 20261208-160129: Every hover card is drawn by the same code
- ADR 20261216-143138: A hover card waits 500 ms on text and 750 ms on a list row, and stays while the pointer or typing holds it
- ADR 20261208-160123: A decision is answered from its hover card, as `/dec N` would answer it
- ADR 20261208-160124: The panel shows what is going on without live counters
- ADR 20261216-143139: The top bar shows the model the session runs on, and a click switches it for this conversation
- ADR 20261214-142007: The sidebar is one webview with folding sections, and shows what the tab with focus is about
- ADR 20261216-143140: The sidebar lists open items first with the done ones folded below, and a row shows only its number and text
- ADR 20261208-160144: List rows have no buttons; a row's actions are in its card
- ADR 20261208-160156: The composer has the focus when a panel comes to the front
- ADR 20261208-160130: Ctrl+C and Esc stop the turn
- ADR 20261216-143137: `/dec` and `/terms` run in the panel without a turn, and other slash commands go to Claude as typed
- ADR 20261208-160137: The `/` list comes from a Claude Code process started only to ask for it
- ADR 20261216-143145: `@` completes files, folders and the conversation's references in one list, ranked by key and name
- ADR 20261208-160138: The composer stays a plain text box, with references drawn on a layer beneath
- ADR 20261216-143146: References show as references in the composer while typed, with cards only once sent
- ADR 20261216-143141: Up and Down in the composer step through what was sent in this panel, like a shell
- ADR 20261216-143142: Claude Code's guess at the next message shows as grey text in the empty composer, taken with Tab

## Outline

The conversation's flow at a glance: what kind of work each stretch of it was, and
what each of the user's messages brought in.

```text
▾ Designing        M1–M4
    M1 Check P13
      D1 P13 outline: where does it show?
    M3 But can we replace built-in outline view…
▾ Building         M5–M9
    M5 …
      T7 …
      PLT-123 …
```

**Decided**
- ADR 20261208-160134: The conversation outline is HITM's own view in the Explorer
- ADR 20261208-160135: Outline phases are labelled by a small model from a fixed list
- ADR 20261216-144042: Under each message the outline lists what that turn brought up first, and Cmd+Shift+O opens it as a quick pick

## Side discussions

Select text in the main discussion, press **Discuss**, and talk about it in a second
panel. The main discussion does not move and does not see the side one.

**Decided**
- ADR 20261216-144044: A side discussion opens in a panel beside the main one, and its passage stays highlighted in the main discussion
- ADR 20261208-160108: Side discussions fork the main session by default
- ADR 20261208-160109: A side discussion is read-only
- ADR 20261208-160110: A side discussion's decisions go to the main session's ledger
- ADR 20261208-160111: A side discussion comes back by Bring back or Merge, with cost hints in tokens
- ADR 20261208-160142: The panel expands a skill's shell step itself in a side discussion
- ADR 20261218-170605: A side discussion numbers its own messages: each shows a badge S1.M1, and Claude gets it as [S1.M1]
- ADR 20261218-170606: [[S1.M3]] is a reference in every panel, and opens the side discussion at that message

## Terms

A term entry is an idea with one chosen word (the term) and retired words. Its words
are found by spelling in documents, code comments and the user's messages, and checked
by confidence:

| Match | Example | Shown |
|---|---|---|
| Exact retired word | `pop-up` | Diagnostic in documents; underline in the user's messages; Stop hook makes Claude restate |
| Inflection | `hover summaries`, "наборы фич" | Of a retired word, a hint in the user's messages and documents; of a term or an open entry's word, its card and colour |
| Typo | `diagarm` | Hint in the user's messages and documents |
| Same meaning, other words | `tooltip` | Not flagged; at most a `terms propose` |

A diagnostic's quick fixes replace the word with the term, retire a near match's form
too, or say the word is not this idea here, a not-here mark kept in the term list for
the whole team. The last two make the checker more exact over time, each a click, not
a chat turn. In code, term words count in comments only, with the code names in them
read as their words; names in the code itself come from the language servers. A term
is renamed across documents, comments, diagrams, code names and the names of files
in one step; ADRs are left as they are.

**Decided**
- ADR 20261208-160116: The term list is keyed by term, and T numbers stay local
- ADR 20261208-160146: Sharing the term list is opted into per repository
- ADR 20261208-160147: `GLOSSARY.md` is kept in step with the term list through a template a model learns once
- ADR 20261208-160117: `CLAUDE.md` imports the glossary, so teammates without `terms` get the terms
- ADR 20261208-160115: One matcher for every check of terms, not Vale
- ADR 20261208-160113: Near matches are hints, in the user's messages and documents only
- ADR 20261208-160114: Near matches use the Orama stemmers, ported to Python for `terms`
- ADR 20261216-143738: A near match compares a word part by part, as an inflection first, then as a typo of one edit (two in parts of nine letters or more)
- ADR 20261216-143740: An inflection of a word counts as a use of it everywhere except the exact checks, and only a retired word's inflection or a typo is a hint
- ADR 20261216-143742: The terms server and `terms` read a file alike, so every count agrees
- ADR 20261208-160151: The terms language server is TypeScript in this repository, and editor-neutral
- ADR 20261208-160153: Retired words are diagnostics in open documents, with the terms server's own quick fixes
- ADR 20261216-172619: A retired word in an ADR gets no diagnostic
- ADR 20261208-160152: Term words are coloured by kind, the same in the editor and in the panel
- ADR 20261208-160155: The editor's hover card is drawn as the panel's card, from the same functions
- ADR 20261216-143741: A hint in a sent message offers only Retire it too, run through the panel
- ADR 20261209-112600: A not-here mark is taken back with Count here again, on Cmd+. where it applies
- ADR 20261216-143748: Go to definition opens a term's glossary section, and Find references reads the index and the open files
- ADR 20261209-101043: References and term words in code count only in comments, and are drawn as decorations
- ADR 20261209-150032: Code comments are read by Pygments in `terms`, which the terms server asks too
- ADR 20261216-143746: A file name several lexers claim is settled in `.gitattributes`, and the editor asks which when the answer matters
- ADR 20261209-110848: A code name in a comment is read as its words, and a retired one gets Replace in the name's style
- ADR 20261209-110849: VS Code also renames a code name with a retired word through the language's own rename
- ADR 20261216-143743: A term's code names come from the language servers' workspace symbols, listed apart from its places
- ADR 20261216-135417: A renamed term's old name becomes a retired word of its entry
- ADR 20261216-135424: A term rename gathers every edit, code names included, in one Refactor Preview
- ADR 20261216-135425: A term rename always opens the Refactor Preview, with every group ticked but the other forms
- ADR 20261216-143744: A term rename starts with F2 or Rename… on a settled term, and writes each place in its own case and number
- ADR 20261216-174711: A term rename writes the article before each place to suit the new term, by sound, in the same edit as the place
- ADR 20261216-143745: A term rename starts the language extensions it needs, and changes the term list only once applied
- ADR 20261216-172618: A term rename leaves ADRs as they are, their names and their text
- ADR 20261216-172554: A term rename also renames the files and folders named after the term, in each name's own style
- ADR 20261216-172621: A file whose new name is taken keeps its name, said in a modal before the preview
- ADR 20261216-172601: Imports follow a renamed file through the language's own rename of an import of it, in the same preview
- ADR 20261216-172602: HITM writes the quoted import paths to a file that moves into a renamed folder
- ADR 20261216-172608: Markdown links and paths in inline code to a renamed file are rewritten, in their own group
- ADR 20261216-172609: Paths in code fences are rewritten where a whole word names a moved file from the project's root
- ADR 20261216-172620: A word in a comment that names a file keeping its name is not renamed
- ADR 20261216-143749: `terms` ships with the extension and installs on its own for CI
- ADR 20261221-091349: HITM's tools are developed in hitm-ide, side by side under tools/, and installed as one hitm plugin
- ADR 20261217-102430: The `terms` folder came over whole: the tool, its tests, and the plugin around it
- ADR 20261217-102447: The extension always runs the `terms` it ships, whatever else is installed
- ADR 20261217-102448: Claude finds the bundled `terms` on PATH in the panel's sessions and VS Code's terminals, and nothing is linked into the home folder
- ADR 20261217-102449: CI installs `terms` with pip from hitm-ide's git URL at a `terms-v` tag
- ADR 20261217-192319: A term's origin is kept in its entry in the shared term list

## Decisions

Two levels. A session's ledger holds decisions while it runs; its numbers (#12,
`[[D12]]`) mean something only in that session. Decisions that outlast the session
are promoted to the project's record, shared in git:

```text
docs/decisions/
  INDEX.md                                   generated from the files
  20261105-155012-build-on-vscode.md
  20261106-163402-side-discussions-fork.md
```

```markdown
---
id: 20261106-163402
status: active          # or: replaced by 20261201-090000
date: 2026-11-06
topic: side-discussions
origin: session cdf890cd-… message 3f2a…
gist: "Should side discussions fork? → agree"
---
# Side discussions fork the main session

What was decided, standing on its own.

## Why
The reasons and the options weighed.
```

An ADR is cited as `ADR 20261106-163402` in plain text, or `[[adr:20261106-163402]]`
for a hover card in HITM, and is replaced by a new one rather than edited.

**Decided**
- ADR 20261208-160118: ADRs are Markdown files in git, one per decision, named by a timestamp id
- ADR 20261208-160157: A ledger decision is open, decided, then promoted, and only the user promotes
- ADR 20261216-144045: Claude writes an ADR's text from the conversation, and `dec promote` writes the rest
- ADR 20261216-144046: A decided card offers Promote to ADR and Change answer, and a promoted one links its ADR
- ADR 20261221-101910: An ADR is amended in its file while its title holds, and replaced by a new one when it no longer does
- ADR 20261208-160159: `CLAUDE.md` imports the ADR index, which stays short
- ADR 20261208-160119: The record's tools are in `dec`, so ADRs work from the CLI
- ADR 20261216-144047: An ADR's file is one document reference keyed by its id, cited as `[[adr:id]]` or `ADR id`
- ADR 20261209-101043: References and term words in code count only in comments, and are drawn as decorations
- ADR 20261208-160202: No CodeLens over code that cites an ADR, nor from git blame
- ADR 20261221-084953: An ADR file has a CodeLens on its title line counting its places in code, which opens Find references
- ADR 20261208-160203: Claude cites the ADR it carries out in a code comment
- ADR 20261216-144048: ADRs are cited and completed in commit messages, and linked in the terminal
- ADR 20261221-091351: hitm-ide makes no commitments to agent-skills
- ADR 20261217-115717: The extension always runs the `dec` it ships, and Claude finds it on PATH with `terms`
- ADR 20261217-115718: CI installs `dec` with pip from hitm-ide's git URL at a `dec-v` tag
- ADR 20261217-192318: An ADR's front matter names its origin by whole session and message ids, with the gist on a line of its own

Later: decisions as comment threads on lines (open, resolved), like review
threads.

**Open**
- Whether a promotion can also go to the user level (the user's `CLAUDE.md` or
  Claude's memory) for decisions about how the user works, not about the project.

## Index and navigation

A newcomer to a big project gets `GLOSSARY.md` but no idea where each term is used.
As language extensions do, HITM indexes in the background. One indexer, `places`,
reads the project's files and transcripts in one pass; what counts as a place is its
providers' to say, each with its own rules: the terms provider finds the term list's
words, and the references provider finds where ADRs, tickets and issues, and document
items are cited, by the panel's rules. A provider judges each file on its own; whoever
reads the index applies what depends on the whole project or on a user's settings:
which items exist, the ticket prefixes, the hosts known as a forge.

| Data | Example | Where it lives |
|---|---|---|
| Where a word appears in the repo | `pop-up` at `docs/ui.md:40` | Local index, rebuilt from the files |
| Where a word came up in a conversation | `warning` in session cdf890cd | Local index, rebuilt from the user's transcripts |
| A person's judgment | "not this idea here" at `api.md:12` | Shared in git, in the term list with its entry |
| Where a term or decision was coined | session cdf890cd, message 3f2a…, with a gist | Its entry in the term list or its ADR |
| The transcript an origin names | session cdf890cd's messages | A local copy, kept while something names it |

Navigation, as for code symbols:

| Command | For a term | For a decision | For a ticket |
|---|---|---|---|
| Go to definition (F12), peek | Its `GLOSSARY.md` section; on a retired word, the term that replaced it | Its file in `docs/decisions/` | Its record in `.claude/tickets/` |
| Go to origin (also in the hover card) | The message it was coined in, opened in the panel | The message it was settled in | Its first citation, from its record's Cited list |
| Find references (Shift+F12) | **Files** from the repo index, **Conversations** from the transcript index | The same | **Files** from the repo index, **Conversations** from its record's Cited list |

Conversation results are not files: the language server returns a read-only text view
of the transcript, and opening it shows the panel at that message. A ticket's
conversation references come from its record rather than the transcript index, so
they outlast transcript cleanup; once the transcript is gone, a reference shows the
quote the record kept. In Zed, definition
and file references work through the same server; Go to origin needs HITM's panel.
Claude Code cleans up its transcripts after a month, so HITM keeps its own copy of
each one an origin names. Without the transcript (a teammate's, or one gone before it
was copied), Go to origin shows the gist.

**Decided**
- ADR 20261221-090246: The repo index is a Python tool of its own, reads code comments as well as Markdown, and keeps a local cache
- ADR 20261221-091335: The shared indexer is called places
- ADR 20261221-091336: A provider is a Python module the indexer imports, through a fixed interface
- ADR 20261221-091348: places ships bundled with terms and dec, never as a plugin of its own
- ADR 20261209-152621: The index reads the code files Pygments has a lexer for, less what git says is not the project's own
- ADR 20261216-144049: The editor keeps the term index current, and says so only when a run takes over a second
- ADR 20261208-160149: The indexer runs glossary sync and shows its conflicts as diagnostics
- ADR 20261221-084942: One indexer reads the files and transcripts, and terms and references are its providers
- ADR 20261208-160154: A not-here mark is a shared judgment about one place
- ADR 20261216-144051: `terms rm` and `terms reopen` put and take back a not-here mark at a place, and `terms N` lists them
- ADR 20261217-192308: Transcripts are indexed locally, and an origin is the user's message a term was proposed or a decision settled in
- ADR 20261221-090252: The index reads transcripts in the same run as files, and keeps both in .claude/hitm/index.json
- ADR 20261218-170540: The transcript index keeps places only, never the text of a message
- ADR 20261218-170552: The transcript index reads only the transcripts Claude Code still keeps
- ADR 20261218-170553: The transcript index is brought up to date with every terms index run, reading only what each transcript added
- ADR 20261218-170554: A place in a conversation shows its session, the message's number, who wrote it, and its line
- ADR 20261218-170604: In a side discussion a place is numbered by the side discussion's own messages, as S1.M1
- ADR 20261218-170555: A term's hover card counts its places in files only, and Find references lists the conversations
- ADR 20261218-170603: Searching conversations reads the transcripts as it searches, with no index of their text
- ADR 20261217-192317: An origin's gist quotes the user's message, after Claude's last sentence before it when the message is short
- ADR 20261217-192328: Every card about a term, a decision, an ADR or a ticket has Go to origin, and a command does it for the editor's cursor
- ADR 20261217-192329: A card whose item has no origin says so above its buttons, with the reason
- ADR 20261217-192330: Go to origin lands under a band naming the item, and an old ADR is found where its decision number was settled
- ADR 20261218-120827: Archived origin transcripts live in ~/.claude/hitm/transcripts/<project>/, outside the editor's storage
- ADR 20261218-120828: The extension copies an origin's transcript on start and when an origin changes, and again while Claude Code's copy is newer
- ADR 20261218-120829: The term list, every ADR, the ledgers' settled rows and a ticket's first citation keep their transcripts
- ADR 20261218-120830: Open session lists sessions only the archive has, marked archived, and Continue puts the transcript back first
- ADR 20261218-120831: An archived transcript is deleted only when nothing names its session any more
- ADR 20261216-144052: Open session lists the project's sessions, and one that is not the main conversation opens read-only beside it
- ADR 20261208-160139: Continue resumes the session, or forks it when a terminal may have it open
- ADR 20261216-144053: A message is addressed by its session and entry id, through a `vscode://` link that works from anywhere
- ADR 20261216-144054: A term in the panel has Go to definition and Find references, with the answers it has in a document
- ADR 20261221-084954: A decision's and a ticket's card in the panel have Go to definition and Find references, as a term's has
- ADR 20261221-084952: A place in a conversation shows in the peek as a read-only view of its transcript, and opening it shows the panel at that message
- ADR 20261208-160200: References in Markdown are found by the terms server, with the panel's rules
- ADR 20261216-144055: In documents a ticket key counts where its prefix is listed or it has a record, and its card's buttons work without the panel
- ADR 20261216-144056: An editor's card has an Open button, and a document's references resolve against its workspace folder, else its project

**Open**
- Whether the origin archive (P43) is worth its space. It keeps whole transcripts,
  tool output included and some 5–7 MB each, for every session an origin names, and
  grows with the number of origins. Without it, an origin whose transcript Claude
  Code has cleaned up would show only its gist, which is what a teammate already
  sees. The transcript index (P39) does not need it: it reads only the transcripts
  Claude Code still has.

## Tickets

Keys matching `hitm.ticketPrefixes` are links to `hitm.ticketUrl`, and so are keys with
a record, such as a ticket linked from another project. Every key the
conversation cites gets a record of what is known about it:

```markdown
---
key: PLT-123
url: "https://…/browse/PLT-123"
title: "Gateway drops orders on reconnect"
title_as_of: 2026-11-18T14:02:00Z via fetch
status: "In Progress"
status_as_of: 2026-11-18T14:02:00Z via PLT-100
fetched: 2026-11-18T14:02:00Z
---

Orders sent during a reconnect are lost; the fix replays the outbox.

## Links

- blocks PLT-130
- parent PLT-100

## Cited

- 2026-11-18T14:05:00Z session 610cfe1d-… entry 7c1… M4: "the reconnect bug in PLT-123 …"
```

**Decided**
- ADR 20261208-160125: Ticket records are local files, and the tracker stays the source of truth
- ADR 20261208-160126: Tickets are fetched by a small background query that finds the tracker's tools with ToolSearch
- ADR 20261216-144057: A ticket record keeps the tracker's own links, and each field its newest value with when and from where
- ADR 20261208-160127: A ticket is fetched only when cited or asked for; linked ones are stubs
- ADR 20261216-144059: A ticket's card shows its fields and their source, and a ticket the tracker says does not exist is an error
- ADR 20261208-160143: GitHub and GitLab issues are tickets, read through `gh` and `glab`
- ADR 20261216-144100: An issue's key names its host, and its record keeps the links GitHub or GitLab gives
- ADR 20261216-144101: An epic's children are a list of their own, up to 100, and its card and graph show the first 8

## Diagrams

Mermaid fences are drawn fitted to the panel, so the whole diagram is in view; a wide
one says it was shrunk, and a click shows it at full size, scrolling sideways. A box
names its term as `[[hover card]]` in its label.

**Decided**
- ADR 20261208-160112: Diagrams are Mermaid text, with boxes citing terms as `[[term]]`
- ADR 20261216-144102: Any reference works in a diagram label, and a box whose label is one reference shows its card anywhere on the box
- ADR 20261208-160145: HITM does not draw `.mmd` files

## Knowledge state

- Assumptions as tracked items: the `/brief` skill already splits facts into known,
  assumed and unknown. Stored assumptions would show what breaks when one is false.
- Bring `/brief` pages into the panel; `/brief` stays the heavier mode for big topics.

## Portability

Keep the terms server and the panel page editor-neutral. Zed extensions cannot draw
panels or webviews today; they can use language servers, so the terms server works
there as is.

## Development

Building HITM, some checks need a person: a card, a colour, a panel drawn again.
The `/manual-test` skill (`.claude/skills/manual-test/SKILL.md`) leaves the person
only those: Claude runs the checks, makes the test files, starts the development
window with what to test already open, and writes a guide where each step is
looked at or clicked.

**Decided**
- ADR 20261216-144103: The development window opens through a workspace file, with what to test already open from `.claude/manual-test.json`
