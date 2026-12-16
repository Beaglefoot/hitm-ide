# Design

How HITM should work and why. [PLAN.md](PLAN.md) lists what is built and what is next.
The decisions behind it are ADRs in [docs/decisions/](docs/decisions/INDEX.md), one
file each; this file says how each part works and cites the ADRs it builds on.
Decisions are first settled in a session's ledger (`dec`), then promoted to an ADR;
the originals of the earliest are in session `cdf890cd` (`dec -s cdf890cd`).

Each section ends with **Decided** (settled, build on it): the ADRs it builds on, each
cited as `ADR id: title`, and the settled details of how it works. Where there is one,
**Open** follows (ask the user before building it).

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
| `PLT-123` | Ticket, from `hitm.ticketPrefixes`, opened with `hitm.ticketUrl` |
| `#12`, `owner/repo#12`, `group/project!12`, a link to one | GitHub or GitLab issue, pull or merge request, on origin's host; a bare `#12` once the host confirms it (see Tickets) |
| `path:line`, `dir/file.ext`, bare `name.ext` | File, linked only when it exists |
| `@path`, `@"path with spaces"`, `@dir/` | A file or folder the message brings along, as Claude Code reads it; linked only when it exists, `@` and quotes kept. A folder link shows the folder in the Explorer |
| `P13`, `[[P13]]` | Document reference: a numbered item a Markdown file defines, such as plan item 13 in PLAN.md |
| `[[DESIGN#outline]]`, `DESIGN.md#outline`, `[text](DESIGN.md#outline)` | Document reference: a heading of a Markdown file |
| `[[adr:20261106-163402]]`, `ADR 20261106-163402` | Document reference: a lasting decision, a file in `docs/decisions/` (see [Decisions](#decisions)) |
| ```` ```mermaid ```` | Diagram |

Claude learns the markup from `src/core/prompt.ts`, appended to the system prompt.

**Decided**
- ADR 20261208-160107: Claude writes Markdown with short references, and the panel resolves them
- ADR 20261208-160121: Term words are found by spelling everywhere, and Claude cites a term by its name
- ADR 20261208-160122: Inline code is a mention of a word, not a use
- ADR 20261208-160133: A reference to nothing is an error, and plain forms link only where the item exists
- ADR 20261208-160140: Document references are found in the project's Markdown with no setting
- The files are the ones git tracks or would track (untracked, not ignored), else a
  walk that skips `node_modules` and build folders; up to 2000 files, none over
  512 KB. They are read in the background when the panel opens and again when one
  changes, only those that changed. A larger repo waits for the indexer.
- A heading is cited as `[[DESIGN#outline]]`, by the file's name (its path when two
  files share the name) and the heading's anchor (as GitHub makes it) or text, and
  shown as the heading; as `DESIGN.md#outline`, plainly or in inline code; or as a
  Markdown link to it, as PLAN.md links its sections. A heading a project file does
  not have is red; a path and anchor in a file that is not one of the project's
  Markdown files stays a file link.
- A document reference's card shows the item's text, whether a checklist item is
  done, and the heading it sits under; a heading's card shows the start of its
  section. A click opens the file at the line. Ticking a box shows at once.
- An item that ends with `(needs: P26, P39)`, as open items in PLAN.md do, is shown
  without that suffix; its card lists each item it needs, by its text and whether
  it is done, a click opening it, and one no file defines as not found. An open
  item's card then says which needs it waits for, or that it is ready when all are
  done.
- A missing document reference is marked when it is drawn, not by the shared rule
  for missing items, since a project may have thousands of headings; the page draws
  the conversation again when a Markdown file changes.
- Claude is told the item prefixes found, and the files that define them, in the
  markup prompt when its session starts; heading references are always in it.
- Sections of `GLOSSARY.md` (see [Terms](#terms)) are heading references. A decision
  file in `docs/decisions/` is read whole into one document reference (see
  [Decisions](#decisions)).

## Conversation panel

- Only the user's messages are numbered (M1, M2, ...); Claude sees the number as a
  `[M7]` prefix. The badge cites the message; `[[M7]]` scrolls to it.
- History is kept per project folder in VS Code's global state, so it survives
  restarts and windows with no folder.
- Permission prompts are VS Code dialogs; Claude's AskUserQuestion becomes quick picks.
- `/dec` and `/terms` run in the panel: output shows at once and costs no tokens, and
  Claude reads it with the next message. `sync` and `scan` go to Claude with the
  skill's text, its shell step already run. Other slash commands go as typed, with no
  message number (Claude Code would not read them as commands otherwise).
- A decision is answered from its hover card as well as with `/dec N` (see
  **Decided** below).
- The HITM activity bar container lists the open conversation's decisions, the
  project's terms, the tickets the conversation cites and its side discussions (see
  **Decided** below).
- Replies show a finished paragraph at a time (see **Decided** below).
- An outline of the conversation in the Explorer (see [Outline](#outline)).
- **Open session** opens an existing session, CLI ones included (see
  [Index and navigation](#index-and-navigation)).
- In the composer, `@` completes files, folders and references, and `/` skills and
  commands (see **Decided** below).
- A tool call's row expands to the whole call and what it returned, for review (see
  **Decided** below).
- Copy buttons on the user's messages, on replies and on code fences (see **Decided**
  below).

**Decided**
- ADR 20261208-160123: A decision is answered from its hover card, as `/dec N` would answer it
- A hover card shows once the pointer rests on a reference for 500 ms, or on a
  sidebar or outline row for 750 ms: longer than VS Code's own 300 ms, so moving
  across text or a list does not flash cards; the keyboard shows them at once.
- A hover card stays open while the pointer is over it, and typing in it pins it. A
  click anywhere else, or leaving the page, lets go of a pinned card, unless it holds
  an answer typed and not yet sent.
- ADR 20261208-160124: The panel shows what is going on without live counters
- Each panel's spinner counts its own session: the main panel the main discussion,
  a side discussion panel that side discussion.
- The model in use shows at the right end of the top bar, with the spinner to its
  left, so the spinner coming and going does not move it. It is the model the
  session reports when it starts, not the `hitm.model` setting, which may be empty
  and leave the choice to the user's Claude Code default. Before the first message,
  it is the model the session will start on, read from Claude Code's list of models.
  A click opens a quick pick of the models Claude Code offers; picking one switches
  this conversation's model from the next message on, without restarting the
  session. The pick is kept with the conversation, so a resumed session starts on
  it, and a new conversation starts on the setting again. Each side discussion panel
  shows and switches its own. A session open read-only and a merged side discussion
  show no model, since they take no messages.
- ADR 20261214-142007: The sidebar is one webview with folding sections, and shows what the tab with focus is about
- Decisions: an Open group, oldest first, each row only its number and question
  ("D3: …"); a Decided group folded below, the same, as Terms has Open and Settled. Answering is in the card, as in the
  conversation: Agree and the answer box, or **Change answer** once decided. Both run
  `/dec N …` through the panel. Clicking a decision scrolls the panel to where Claude
  raised it: the first reply that cites it, else its `dec add` call.
- ADRs, after Decisions, shown only when the project has decision files. Cited: the
  ones the user's messages and Claude's replies in the listed conversation cite
  (`[[adr:id]]` or `ADR id`, not in code), newest citation first. Not cited, folded
  below: the rest, active ones first, each newest first. A row shows `ADR <id>` and
  the title; its dot is filled green while it stands, dashed once replaced. Clicking
  one opens its file; its card is the decision's card, with **Go to** on a cited
  one, which scrolls the panel to the message that last cites it.
- Terms: open proposals, then settled terms folded below. A row shows only the term
  (for an open one, the recommended word). An open term is settled from its card, in
  the sidebar and the conversation alike: a box filled with the recommended term, which
  can be edited, the other words as buttons that fill it, and **Settle** (or Enter),
  which runs `/terms N <term>`. A settled term's card shows its retired words.
- Row dots: hollow yellow for open, filled green for decided and settled, so done
  reads the same in both lists; a ticket's dot is its status category, dashed for a
  stub.
- Tickets has two groups. Mentioned: the keys cited in this conversation and its
  side discussions, newest first. Unmentioned: tickets with a record, linked at any
  distance from the mentioned ones, that the conversation never cites itself; by key.
  Tickets the tracker said do not exist are left out.
- ADR 20261208-160144: List rows have no buttons; a row's actions are in its card
- The sidebar shows what is relevant to the tab with focus (P96), never two things
  mixed: a conversation's tab (the main one, a side discussion's or a session open
  read-only) shows that conversation's lists, as above; a file's tab shows only
  what the file holds. Focus moving to the sidebar itself, or to a tab that is
  neither, leaves what is shown; once the shown file has no tab left, the focused
  file's tab, else the conversation.
- A file shows its name where a conversation's title goes, then its sections, in
  the conversation's order: the ADRs it cites, one list, with no Not cited group
  (that would be every other ADR, the same for any file); the terms it uses (by
  their words, in prose or code comments, counted as `terms where` counts them),
  in Open and Settled as the conversation's are, those with a retired word first
  in Settled and flagged; the other document references; the tickets, Mentioned
  (cited in the file) and Unmentioned (tickets with a record linked at any
  distance from those, which the file never cites), as the conversation's are.
  Each row says how many places the file has it, and a click goes to the first;
  its card is the usual one, so Find references still reaches the whole project.
  The terms server answers with `hitm/fileItems`, from its reading of the file, so
  the lists agree with the card's count and Find references. A term word inside a
  reference counts there too (`ADR` in `ADR 20261208-160128`), though the editor
  colours it as the reference. Things that point at the file rather than sit in
  it, such as the conversations that discussed it, wait for the transcript index
  (P39).
- Side discussions come last, after Tickets: an Open group, then Merged folded below,
  oldest first, each row only its number and the start of its quote ("S2: …"), as
  Decisions has. Clicking one opens it; its card has **Go to**, which scrolls the
  panel to the passage, as a mentioned ticket's card has Go to. In a session open
  read-only, opening one says to continue the session first.
- A hover card closes when the list under it scrolls, in the sidebar and the outline
  as in the conversation panel, unless something is being typed in it.
- ADR 20261208-160129: Every hover card is drawn by the same code
- ADR 20261208-160156: The composer has the focus when a panel comes to the front
- Up and Down in the composer step through what the user sent in this panel, like a
  shell: messages and slash commands, a repeat in a row kept once. Up works only with
  the caret on the first line and Down only on the last, so the keys still move
  within a message of several lines. What was typed before the first Up comes back
  after Down past the newest; typing in a recalled message makes it the new draft.
- After a turn, Claude Code's guess at the next message (the SDK's prompt
  suggestions) shows as grey text in the empty composer, with "(Tab to use)". Tab puts
  it in the box to edit; typing, sending or a new turn drops it. Enter on the empty
  composer never sends it. Side discussions get them too, each from its own session.
  Claude Code decides when to offer one (not on the first turn, not in plan mode) and
  its `promptSuggestionEnabled` setting turns them off; the panel has no setting of its own.
- ADR 20261208-160130: Ctrl+C and Esc stop the turn
- The user's messages show as a band of their own colour from the panel's left edge
  to its right, as Claude Code marks them; the text stays in the reply column.
- ADR 20261208-160131: A reply shows a finished paragraph at a time
- ADR 20261208-160132: Code fences are coloured by Shiki with the editor's own theme
- ADR 20261208-160141: Copy buttons show on hover, and a reply is copied by the turn
- Each of the user's messages has a copy button, beside its badge, which copies it
  as typed, without the `[M7]` prefix or what it carried from side discussions.
- Each code fence has a copy button in its top-right corner, outside the part that
  scrolls sideways, which copies only the code, without the fence lines. The command
  in an expanded tool row is a fence too, so it has one.
- Side discussions and sessions open read-only have the same buttons, and so do
  replies in a merged side discussion.
- ADR 20261208-160136: A tool call is one line that expands to Claude Code's own record of it
- An edit or a write expands to a diff, as in Claude Code: changed lines on VS Code's
  diff colours, numbered as Claude Code numbers them (a removed line by the old file,
  the rest by the new), with three unchanged lines around each change and the code
  coloured in the file's language. A write that made a file shows its content as code
  coloured by its language, marked as a new file, not as a block of added lines. Its
  row keeps the file and adds the lines it added and removed (`+12 −3`), so the size
  of a change shows without expanding. The result text, which only says the file was
  changed, is left out unless the call failed.
- The whole output shows, in a box that scrolls past about 20 lines: no "show more"
  step. Colour codes are taken out.
- ADR 20261208-160137: The `/` list comes from a Claude Code process started only to ask for it
- `@`, at the start or after a space, lists in one list, best match first: files,
  folders, decisions, terms, tickets, messages and side discussions. A file inserts
  `@path` (quoted when it has a space), which Claude Code expands into the file as in
  the CLI. A folder inserts `@dir/` and goes on to list what is in it. A reference
  inserts its `[[…]]` form: `[[D3]]`, `[[M5]]`, `[[S1]]`; a settled term by name
  (`[[hover card]]`), an open one by number (`[[T6]]`). A ticket inserts its key.
- The files are the project's git file list (tracked and untracked, not ignored), as
  for file links; outside git, `@` offers no files. A match in a file's name comes
  before one in its path, and letters typed with gaps match only within the name:
  across a whole path they match nearly anything.
- A reference matches by its key (D3, PLT-12), and a term by its name and retired
  words; the text of a question, message or passage counts only where the typed
  letters appear together, and below a key. With nothing typed after `@`: open
  decisions and terms and the last five messages, then the top level of the project,
  then the rest.
- While the list shows, Up and Down move in it, and so do Ctrl+N and Ctrl+P, as in
  Emacs and shells (Ctrl on every platform, so Cmd+N and Cmd+P keep their meaning on
  macOS). Enter and Tab take a row, and a click takes one. Esc closes it without stopping Claude, and it stays closed until the next
  `@` or `/`. Side discussions get the same lists.
- References in the composer show as references while the message is typed, picked
  from the list or typed by hand: a tint in the link colour behind `[[D3]]`, `[[hover
  card]]`, `PLT-12`, and `@path` once the file or folder is found; a reference to
  nothing gets the red wavy underline instead. Hover cards and clicks come only once
  the message is sent. Terms are not found by spelling there, so ordinary typing is
  not marked.
- ADR 20261208-160138: The composer stays a plain text box, with references drawn on a layer beneath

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
- Cmd+Shift+O (Ctrl+Shift+O), Go to Symbol in Editor, opens the outline as a quick
  pick while either panel is active; elsewhere the key works as before.
- ADR 20261208-160135: Outline phases are labelled by a small model from a fixed list
- Under each message: the decisions raised, the terms proposed and the tickets cited
  for the first time in the conversation, in that turn, and the side discussions
  started on a passage of that turn (the message or a reply to it). In a session written without
  the markup instructions, a decision is raised where a reply first cites it plainly
  (`D3`, `dec 3`). Their rows show the usual
  hover cards; clicking one scrolls the panel to where it came up, and clicking a
  message scrolls to the message. A side discussion's row scrolls to its passage,
  like every other row, and its card has **Open**. The Cmd+Shift+O quick pick lists
  side discussions too, under their message, and picking one does the same.

## Side discussions

Select text in the main discussion, press **Discuss**, and talk about it in a second
panel. The main discussion does not move and does not see the side one.

**Decided**
- It opens in a second panel beside the main one, with a marker in the main
  discussion linking to it.
- The passage stays highlighted in the main discussion, even where it crosses links,
  code or paragraphs. Hovering it shows the side discussion's hover card; clicking it
  opens the side discussion.
- ADR 20261208-160108: Side discussions fork the main session by default
- ADR 20261208-160109: A side discussion is read-only
- ADR 20261208-160110: A side discussion's decisions go to the main session's ledger
- ADR 20261208-160111: A side discussion comes back by Bring back or Merge, with cost hints in tokens
- ADR 20261208-160142: The panel expands a skill's shell step itself in a side discussion

## Terms

A term entry is an idea with one chosen word (the term) and retired words.

Checks, by confidence:

| Match | Example | Shown |
|---|---|---|
| Exact retired word | `pop-up` | Diagnostic in documents; underline in the user's messages; Stop hook makes Claude restate |
| Inflection | `hover summaries`, "наборы фич" | Of a retired word, a hint in the user's messages and documents; of a term or an open entry's word, its card and colour |
| Typo | `diagarm` | Hint in the user's messages and documents |
| Same meaning, other words | `tooltip` | Not flagged; at most a `terms propose` |

Quick fixes on a diagnostic: **replace** with the term; **retire it too**, on a
near-match hint, which adds the form as a word of the entry (`terms alias`), so the
next match is exact; **not this idea here** (`terms rm N @ path:line:col`),
kept in the term list and shared with it, so it does not come back for anyone. The last two make the checker more exact
over time, each a click, not a chat turn.

A not-here mark is taken back from the editor with Cmd+., since Cmd+Z cannot: it is
not an edit of the file. On a place a not-here mark covers, Cmd+. offers **Count
here again** (`terms reopen N @ path:line:col --text -`), though the place has no
diagnostic. The server keeps the places it leaves out for a not-here mark, so it
knows where to offer it, in every editor. No message follows a not-here mark: the
diagnostic going away says it was made.

Code: term words count in comments and docstrings only, read as Markdown, with
the code names in them split into words (`hoverCard`, `hover_card` read as `hover
card`). The code itself is not checked; renaming a name is the language's own
server's job.

**Decided**
- ADR 20261208-160113: Near matches are hints, in the user's messages and documents only
- ADR 20261208-160114: Near matches use the Orama stemmers, ported to Python for `terms`
- A near match is looked for only in what exact matches leave, and only as an
  inflection first, then as a typo, longest word first. It compares the word part
  by part, with the same text between parts (any spaces for a space, else the exact
  text: `pop-up`): each part the same, or with the same stem, and at most one part
  misspelt. A typo is one edit, a swap of two letters counting as one, or two edits
  in parts of 9+ letters; it compares the words as written, and without a final `s`
  the word lacks (`diagarms`), not their stems, which are too loose for typos
  (`discuss` and `dismissal` stem one letter apart). A part with `*` matches only as
  `terms` reads it.
- A hint is an inflection of a retired word (`hover summaries`) or a typo of any
  word (`diagarm`). An inflection of a term or an open entry's word is how the word
  is used, so it gets no hint but the word's card and colour, wherever the exact
  word gets them: documents, the user's sent messages and Claude's replies in the
  panel.
- The index and `terms where` count inflections of every word, retired ones too,
  found as the server finds them, so the card's count and `terms where` agree;
  `where` lists each as `inflection of 'hover card'`, and find references lists the
  same places. `terms check` and the Stop hook stay exact. A mark on an inflection
  keeps its text as written, as on a near match. A stemmer can join unrelated words
  (`dismissed` and `dismissal`); "not this idea here" takes such a place out.
- ADR 20261208-160115: One matcher for every check of terms, not Vale
- A hint in a sent message has a faint dotted underline; its card shows the hint's
  text. A sent message cannot be edited and is not a place in a file, so its card
  offers neither **Replace** nor **Not this idea here**; on an inflection of a
  retired word it offers **Retire it too**, which runs `/terms alias N -w WORD` in
  the panel, and the word is then underlined as retired.
- ADR 20261208-160116: The term list is keyed by term, and T numbers stay local
- ADR 20261208-160146: Sharing the term list is opted into per repository
- ADR 20261208-160147: `GLOSSARY.md` is kept in step with the term list through a template a model learns once
- ADR 20261208-160151: The terms language server is TypeScript in this repository, and editor-neutral
- It reads Markdown prose first, as `terms index` reads it: code fences, inline code
  and `>` quotes skipped, longer words matched first. So a hover and `terms where`
  agree on what counts.
- ADR 20261209-101043: References and term words in code count only in comments, and are drawn as decorations
- ADR 20261209-110848: A code name in a comment is read as its words, and a retired one gets Replace in the name's style
- ADR 20261209-110849: VS Code also renames a code name with a retired word through the language's own rename
- ADR 20261209-112600: A not-here mark is taken back with Count here again, on Cmd+. where it applies
- ADR 20261209-150032: Code comments are read by Pygments in `terms`, which the terms server asks too
- In code it reads the comments as Markdown: cards,
  colours, diagnostics, hints and their quick fixes, as in a document. The colours
  are decorations from `hitm/codeTokens`, in the term colours' settings, since
  semantic tokens would take the language's own away. A commit message keeps
  references only.
- A code name in a comment (`hoverCard`, `POP_UP`, `HTTPServer`) is split at case
  changes and underscores, an acronym kept whole and digits kept with the letters
  before them, and an entry's word is compared with it as words (`pop-up` as `pop
  up`). A word matches any run of whole parts (`view` in `sidebarView`), longest
  first; where two words of an entry read alike, the term's wins. Exact matches and
  inflections count (`hoverCards`), never typos, which would guess at a name
  someone chose. A name in inline code is a mention, as elsewhere.
- A retired word in a code name is flagged, and Cmd+. offers three fixes:
  - **Replace with "conversationPanel" in this comment**: the name written with the
    term in its own style (`CONVERSATION_PAGE` becomes `CONVERSATION_PANEL`,
    `pictureView` becomes `diagramView`, `popUps` becomes `hoverCards`). Not
    preferred, since the name in the code keeps its word until it is renamed.
  - **Rename "conversationPage" to "conversationPanel" in the code and its
    comments**, where the file's code has the name: the language's own rename,
    from the first place in the code it accepts, then the new name written over
    the old in the comments of every file it changed, which a language's rename
    may leave alone. Only VS Code's client can ask the language's rename, so it
    offers this one; another editor gets the other two.
  - **Not this idea here** on the whole name (`terms rm N @ path:line:col -w
    NAME`); the server gives `terms` the comments alone as the file's text, so both
    find the same words around it.
- **Not this idea here** names the idea it is not, by its term (else its
  recommendation), everywhere it is offered: `Not this idea here: "pop-up" is not
  "hover card" (T1) in this place`; the word alone does not say which idea.
- Code names in the code itself, outside comments, come from the language servers
  (P93): VS Code's client asks each for its workspace symbols with a term's words,
  each run together (`hovercard`) and joined by `_` (`hover_card`), and keeps the
  declarations whose names hold one, split as in comments (exact matches and
  inflections, never typos), a one-word name (`Diagram`) too. Only declarations
  in the project's own files count, as the index takes them: what git lists, less
  what it calls vendored or generated. Only VS Code's client can ask, and a
  server's answer depends on what it has loaded, so they are listed apart from the
  places, never in the count `terms where` gives. They get no diagnostics, so the
  language's own hover is not crowded.
  - The card has a **Code names** line after the count: the first five, each in its
    word's colour (a name with a retired word in amber, and those first) and a link
    to its declaration, then `and N more`. The panel's cards (conversation, side
    discussion, sidebar and outline) show the same line.
  - A hover cannot be drawn again once shown, so the editor's hover waits for the
    language servers 400 ms and shows what came in time. The answer is kept for
    each term until a file changes on disk, by the editor or not (Claude, git, a
    build), so the next hover has it. The panel's cards ask when they show and are drawn again when it comes.
  - Find references (Shift+F12, and the card's button) lists them after the
    places, in the same peek, grouped by file as VS Code groups every reference;
    each at the name in its declaration. A name's uses are the language's own
    Shift+F12 on it.
- ADR 20261216-135417: A renamed term's old name becomes a retired word of its entry
- ADR 20261216-135424: A term rename gathers every edit, code names included, in one Refactor Preview
- ADR 20261216-135425: A term rename always opens the Refactor Preview, with every group ticked but the other forms
- Renaming a term (P28) starts with F2 on the term or an inflection of it, in a
  document or a comment, or with **Rename…** on a settled term's card (the editor's
  hover and the panel's). F2 on the term in a Markdown heading renames the term,
  not the heading. F2 on a retired word says it is retired and that Replace
  writes the term; an open entry is settled first.
  - It writes the term and its inflections only, wherever find references lists
    them: Markdown, code comments, the glossary. Retired words keep their
    diagnostics, whose Replace then writes the new term. Each place keeps its case
    and number (`Hover cards` becomes `Info cards`, `HOVER CARD` becomes `INFO
    CARD`); another inflection (`наборы фич`) gets the new term as written, in its
    own group of the preview, unticked, to tick the ones to change. A code name in a comment is
    written in its style (`hoverCard` becomes `infoCard`). A diagram's `[[hover
    card]]` label in a ```mermaid fence, which prose reading skips, is found in
    the project's Markdown and renamed too. Inline code is a mention and stays.
  - Its code names are renamed too, each through its language's own rename from
    its declaration (VS Code's client only); a name the language cannot rename is
    named in a message. Every rename is computed on the files as they are and all
    of it opens in one Refactor Preview, grouped as places, other forms, diagram
    labels and code names, where each can be unticked, since a language's rename
    leaves strings, stored fields and other repositories alone; what is kept is
    applied at once. VS Code opens the preview only for edits it is told need
    confirmation, leaves those unticked, and takes no button from an extension
    there; so every edit needs confirmation, and once the preview opens HITM
    ticks each group but the other forms through the preview's own commands
    (grouped by type, a group's row ticks the group). Should that fail, the
    boxes are ticked by hand, as the status bar says while the preview is open.
  - A language's code names are found only while its extension runs, which
    VS Code starts once one of its files is open in an editor: the rename first
    opens one of the project's files of each kind and starts the extensions that
    wait for them. In Restricted Mode some (TypeScript's among them) do not run
    at all, and the rename says their code names are left. A name is renamed as
    the language takes it, without the signature or owner its symbol may show
    (`renderHoverCards()`).
  - Once applied, `terms rename N TERM` makes the new term the entry's and the
    old one a retired word, so a place the rename left is flagged. It writes the
    new term into ideas and into the words around not-here marks, as the files
    now read, and moves the glossary sync's base, so the next sync expects the
    glossary renamed and only adds the old term to its retired words. The term
    index waits until then: a sync between the files and the list would take the
    renamed glossary entry for a new term.
  - Only VS Code's client renames code names and the term list, so the server
    offers rename only to a client that says it does; another editor gets none
    until P52.
- A code file's comments come from `terms comments`, which reads them with
  Pygments' lexer for the file's name (bundled with `terms`, so nothing is
  installed), else for the editor's language id: comments and docstrings, their
  markers blanked, everything else blanked at its place. The server keeps one
  `terms comments --serve` running and asks it for every code document, so the
  server and the tool read the same comments, and neither keeps rules of its own
  for each language. Without `terms`, a code file has none, and only the decisions
  it cites count. `--text -` gives `terms rm` and `terms reopen` the whole file,
  and the tool reads its comments as the server does.
- Some file names are claimed by several lexers (`.fs`: F# or Forth; `.m`, `.pl`,
  `.v`). The file's `linguist-language` in `.gitattributes` picks one; else, for
  an open file, the editor's language id; else Pygments' guess. When no attribute
  chose and the candidates read the file's comments differently (`.h`, C or
  Objective-C, reads alike and is never asked about), the server asks, on opening
  such a file: `Which language are *.fs files in this project? The answer goes in
  .gitattributes.` with the candidates, the editor's first, and **Not now**. It
  asks with a notification, once a session per name, and, since VS Code hides a
  notification after a few seconds and lets no extension keep one, also on the
  file: an information diagnostic on its first line whose quick fixes are the
  answers (**Read \*.fs files as F#**, …, **Not now**), kept until answered or
  answered Not now for the session. The answer is saved by `terms language '*.fs' F#` as
  `*.fs linguist-language=F#`, so the index and every editor read such files
  alike; `terms index` lists the names it guessed and the line that settles each.
- `terms index`, `terms where`, `terms check`, find references and the card's count
  read code comments as the server does, code names split (exact matches and
  inflections, never typos; `check` exact only), so a code file's places count. The
  index reads the files git lists that Pygments has a lexer for by name, prose
  lexers (Markdown, plain text, reStructuredText) aside. Code that is not the
  project's own is what git says is not: ignored files and submodules, which it
  does not list, and files git attributes call vendored or generated
  (`linguist-vendored`, `linguist-generated`). No folder name is guessed at, so
  a team's own `vendors/` counts. `terms N` reads a code file's comments, so it finds a mark on a line that
  also holds code (`let y = 3; // a popUp`). `terms` splits code names with a
  Python port of the server's splitter; both test it against `test/names.json`.
- The words of open entries count as well as settled ones. An open entry's card says
  it is open and shows the recommendation; a retired word's card names the term that
  replaced it. A card shows the term, its number, its idea, its other words and how
  many places its words appear in.
- Go to definition opens the term's section in the glossary once a glossary sync has
  run (the first heading that names the term, else the first line that does), and
  otherwise its entry in `.claude/terms.json`.
- Find references lists every place the entry's words appear: it brings the index up
  to date as `terms where` does, then reads the files the index names and the open
  Markdown files, so unsaved edits count. Conversations come with the transcript
  index.
- ADR 20261208-160152: Term words are coloured by kind, the same in the editor and in the panel
- ADR 20261208-160155: The editor's hover card is drawn as the panel's card, from the same functions
- ADR 20261208-160117: `CLAUDE.md` imports the glossary, so teammates without `terms` get the terms
- ADR 20261208-160153: Retired words are diagnostics in open documents, with the terms server's own quick fixes
- `terms` will ship with the extension, so every user of it has the tool, and be
  installable on its own, so CI can run `terms check`.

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
origin: session cdf890cd #12
---
# Side discussions fork the main session

What was decided, standing on its own.

## Why
The reasons and the options weighed.
```

- Cited as `ADR 20261106-163402` in plain text, or `[[adr:20261106-163402]]` for a
  hover card in HITM. A GitHub autolink rule can make the plain form a link.
- A decision is never edited into a different one: a new file replaces it, and the
  old one's status says so. Hover cards show replaced decisions as such, and Claude
  says when a new decision conflicts with an active one.
- A section of this file cites the ADRs it builds on under **Decided**, one line
  each, `ADR id: title`, so the line reads without HITM and HITM links the id; the
  decision itself is written only in its ADR.

**Decided**
- ADR 20261208-160118: ADRs are Markdown files in git, one per decision, named by a timestamp id
- ADR 20261208-160157: A ledger decision is open, decided, then promoted, and only the user promotes
- Claude writes the ADR from the conversation: a title stating the decision, the
  decision standing on its own (no ledger numbers), and `## Why` with the reasons and
  the options weighed. `dec promote N -t TITLE --topic TOPIC [--replaces ID]` takes
  that text on stdin (the row's answer without it) and writes the rest: the id, the
  file name, front matter with `origin: session <id> #N`, the index, and the row's
  status `promoted` with the ADR's id. Without a title it shows the row and the topics
  in use, which is what `/dec promote N` hands Claude. Only a decided row can be
  promoted, and only once.
- A decided card has Promote to ADR and Change answer; Change answer puts the box, filled
  with the answer, in place of the answer's line. A promoted card links its ADR, with
  its title, and has neither; before the page has read the file the link is by id,
  and the extension finds the file by the id its name starts with, so the outline's
  cards link it too. Claude suggests in a line which decided decisions shape the project
  beyond the session, and never promotes one itself. From a side discussion,
  Promote to ADR runs in the main conversation, since a side discussion never edits
  files; a session open read-only asks for Continue.
- ADR 20261208-160158: An ADR is replaced by a new one, never rewritten
- ADR 20261208-160159: `CLAUDE.md` imports the ADR index, which stays short
- ADR 20261208-160119: The record's tools are in `dec`, so ADRs work from the CLI
- A decision file is read whole into one document reference keyed by its id: the id
  from the front matter, else from the start of the file name; the first top-level
  heading as its title (else the slug); the paragraph under it; and the front
  matter's status, date and topic. Its headings stay heading references. A file with
  no id, `INDEX.md`, and files in subfolders are not decisions.
- `[[adr:id]]` reads as the decision's title, as a heading reads as its text, and is
  red when no file has the id. `ADR id` is linked as written, only where the file
  exists and in capitals, as plain items are. In inline code it is a mention.
- A decision's card shows its id, status (replaced in the colour of an item to do), topic,
  title, date, opening paragraph, and the decision that replaced it, a click opening
  that one. Completion offers decisions by title or id and inserts `[[adr:id]]`.
- Claude is told about decision files in the markup prompt only when the project has
  some.
- ADR 20261209-101043: References and term words in code count only in comments, and are drawn as decorations
- ADR 20261208-160202: No CodeLens over code that cites an ADR, nor from git blame
- ADR 20261208-160203: Claude cites the ADR it carries out in a code comment
- In commit messages: Source Control's commit message box and `COMMIT_EDITMSG` get
  the cards; typing `ADR` in either offers the project's decisions by id or title,
  active ones first, and inserts `ADR id`, the form GitHub and `git log` read. In the
  terminal, `ADR id` is a link to its file where it exists, in the project of the
  folder the shell is in. Commit messages shown by blame or the Timeline are out of
  reach.
- The extension starts by itself in a workspace with files in `docs/decisions/`.

Later: decisions as comment threads on lines (open, resolved), like review
threads.

**Open**
- Whether a promotion can also go to the user level (the user's `CLAUDE.md` or
  Claude's memory) for decisions about how the user works, not about the project.

## Index and navigation

A newcomer to a big project gets `GLOSSARY.md` but no idea where each term is used.
As language extensions do, HITM indexes in the background.

| Data | Example | Where it lives |
|---|---|---|
| Where a word appears in the repo | `pop-up` at `docs/ui.md:40` | Local index, rebuilt from the files |
| Where a word came up in a conversation | `warning` in session cdf890cd | Local index, rebuilt from the user's transcripts |
| A person's judgment | "not this idea here" at `api.md:12` | Shared in git, in the term list with its entry |
| Where a term or decision was coined | session cdf890cd, message 3f2a…, with a gist | Its entry in the term list or its decision file |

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
Without the transcript (a teammate's, or a deleted one), Go to origin shows the gist.

**Decided**
- ADR 20261209-150019: The repo index lives in the `terms` tool, reads code comments as well as Markdown, and keeps a local cache
- ADR 20261209-152621: The index reads the code files Pygments has a lexer for, less what git says is not the project's own
- The editor runs `terms index` when a panel opens the project and again when a
  file of it or the term list changes, one run at a time. A status bar item shows
  "Indexing terms" only while a run takes longer than a second.
- ADR 20261208-160149: The indexer runs glossary sync and shows its conflicts as diagnostics
- ADR 20261208-160150: Document references stay with the editor's Markdown reader, apart from the term index
- ADR 20261208-160154: A not-here mark is a shared judgment about one place
- `terms rm N @ path:line` marks a place (`:COL` picks one of several words on the
  line); `terms reopen N @ path:line` takes it back, and `terms reopen N @ path`
  takes back every mark of N in that file, including ones whose words have changed.
  `terms N` lists the marks with the lines they cover now, or says one no longer
  matches. Removing a word from an entry drops its marks. Claude marks a place only
  when the user says the word means something else there.
- ADR 20261208-160120: Transcripts are indexed locally, and an origin is kept with a gist and an archived transcript
- **Open session** lists the project's sessions, from the panel and the CLI, newest
  first, without side discussions. Opening one at a message is a single internal
  entry point that the session link, Go to origin and conversation search all use.
- A session that is not the main conversation opens read-only in its own panel
  beside the main one: the panel's history when it kept one, otherwise the
  transcript (the user's messages numbered as typed, Claude's replies, a line per
  tool call). **Continue this session** makes it the main conversation, and the
  conversation it replaces is kept for the picker, as one New conversation replaces is.
- ADR 20261208-160139: Continue resumes the session, or forks it when a terminal may have it open
- The panel sends each message under its entry's id, so a link to a message the
  panel sent finds it in the transcript and in the panel's history alike.
- `vscode://local.hitm-ide/session/<id>?message=<uuid>` opens that transcript
  read-only in the panel at the message, CLI sessions included; it works from any
  file, the terminal or a browser. The panel offers Continue this session, and
  Discuss to fork a side discussion from that point. M numbers stay per session; a
  message in another session shows as "M7 in cdf890cd".
- A term in the conversation panel, the sidebar or the outline has Go to definition
  and Find references, as its words have in a document: buttons on its card (a
  retired word's and a near match's too, for the entry they point to), and F12 and
  Shift+F12 on a focused term. A near match in a document answers F12 and
  Shift+F12 the same way, with the entry its hint names; its hover stays the hint.
  Clicking it still pins the card. The panel asks the terms server for the entry
  by its number, so the answers are those F12 and Shift+F12 give in a document:
  the definition opens in the editor, and the references show in VS Code's peek at
  the definition, the definition among them. They cover the project's files for
  now; places in conversations come with the transcript index (P39, P40).
- ADR 20261208-160200: References in Markdown are found by the terms server, with the panel's rules
- Left out of documents: a bare `#12`, which only the host could confirm, and the
  session's own references (`D3`, `M7`, `S2`), which mean nothing in a file.
  Decisions cited outside Markdown are under [Decisions](#decisions).
- A ticket key counts in a document when `hitm.ticketPrefixes` lists its prefix or
  the panel has a record of it, so `COVID-19` in prose is not a ticket. Its card is
  the record's, with the panel's buttons: Fetch (Fetch again) with its cost, List
  children for an epic, Show graph when it has links. They run in the window as the
  panel's do, and work without the panel open. A hover cannot be drawn again while
  it is shown, so a notification says what is being done ("Fetching PLT-123…")
  while it runs, the status bar says when it is done, and the result shows on the
  next hover.
- A card has an Open button where the panel says "Click to open", since a click in
  the editor places the cursor; the file is named once, in the card's head. A
  ticket's card has no Open: VS Code's own line for the ticket's link opens it. A
  missing reference's card says where it was looked for; it is not a diagnostic.
- References resolve against the document's workspace folder, else its term list's
  project, else its git repository. A file in none of them has no reference cards,
  since reading the folder it sits in could mean the whole home folder.

## Tickets

Keys matching `hitm.ticketPrefixes` are links to `hitm.ticketUrl`. Every key the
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
- Links are the tracker's own: issue links, parent and subtasks (linked PRs once
  GitHub is read). Commits and decisions that cite a key are looked up live, not
  stored. Two keys in one message are not linked.
- ADR 20261208-160127: A ticket is fetched only when cited or asked for; linked ones are stubs
- Each field keeps the newest value from any source, with when and via what; the card
  says "status as of 14:02 via PLT-100". A fetched ticket's links are replaced by its
  next fetch; a stub's link back is kept until the stub is fetched.
- A ticket's card shows type, status and its source, title, gist, links, how often it
  is cited, and **Fetch** with the last fetch's size, **Show graph** and **Open**.
- A ticket the tracker said does not exist is marked as an error: its references in
  the conversation take the error colour with a wavy underline, its card a
  **not found** badge, and its sidebar row an error-coloured dot and description.
  Only the tracker's own answer counts: a lookup in which no tracker tool answered (its
  MCP server did not connect, or no tool was found) is a failed fetch, not a missing
  ticket. A not-found card keeps **Fetch again**, so a ticket made since can be read.

- ADR 20261208-160143: GitHub and GitLab issues are tickets, read through `gh` and `glab`
- An issue's key names its host (`github.com/owner/repo#123`, `host/group/project!45`,
  `host/group&6` for an epic), so every form cites one record; it is shown short:
  `#123` in origin's repository, `owner/repo#123` on its host.
- Links kept: on GitHub the parent, sub-issues and the pull requests that close it;
  on GitLab the epic as parent, related issues, and the merge requests that close it.
  Pull and merge requests get records too, with their status (open, draft, merged,
  closed) and the issues they close. Status is Open or Closed, with the reason when it
  was not planned or a duplicate.
- Children are kept as their own list on the epic, with when they were listed and the
  tracker's count when it has more than the 100 kept. **Fetch again** on the epic leaves
  the list alone; the next **List children** replaces it. Each child gets a stub with a
  parent link back, and a stub that is no longer a child loses it.
- The card shows the first 8 children and how many more there are. The graph shows an
  epic's first 8 children and folds the rest into one "+N children" box, which shows
  them all when clicked.

## Diagrams

Mermaid fences are drawn fitted to the panel, so the whole diagram is in view; a wide
one says it was shrunk, and a click shows it at full size, scrolling sideways. A box names its term as `[[hover card]]` in its label.

**Decided**
- ADR 20261208-160112: Diagrams are Mermaid text, with boxes citing terms as `[[term]]`
- Any `[[…]]` reference works in a label and resolves as it does in text; one naming
  nothing is an error. `A[[Load]]`, right after a node id, is Mermaid's subroutine box
  and is left alone.
- A box whose whole label is one reference shows its card anywhere on the box, and a
  click pins it; a reference among other words in a label is marked on its words only.
  A click elsewhere on a wide diagram still switches it between fitted and full size.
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

- The development window opens the repository through `.vscode/dev.code-workspace`,
  from F5 and from Claude's `code --new-window --extensionDevelopmentPath=REPO
  REPO/.vscode/dev.code-workspace` alike. VS Code will not open a plain folder in a
  second window, but it does open a workspace file that names it, so the window has
  the project as its folder: HITM starts on its own, and the Explorer and search
  work.
- Claude writes `.claude/manual-test.json` (git ignores it): the files to open,
  each at a line and column, and the sessions to open read-only, each at a
  message. A development build opens them when it starts, the first file in front;
  a normal one never reads the file. Past sessions are used rather than new
  messages, so a test costs no turn.
- When the file changes, the window reloads, so a fix Claude builds comes up with
  the same tabs; `{"close": true}` closes the window when the test is over.
- While the window is open, `.claude/manual-test.window` holds its extension
  host's process id, so Claude knows whether to start a window or rewrite the
  setup.
