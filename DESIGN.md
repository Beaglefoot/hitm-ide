# Design

How HITM should work and why. [PLAN.md](PLAN.md) lists what is built and what is next;
this file is the lasting record of the decisions behind it. Decisions are first
settled in a session's ledger (`dec`), then written here; the originals for
everything below are in session `cdf890cd` (`dec -s cdf890cd`).

Each section ends with **Decided** (settled, build on it) and, where there is one,
**Open** (ask the user before building it).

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
- VS Code first, giving up Zed's speed for more established ground. Terms stay a
  separate language server and the panel page stays plain web, so Zed can follow.
- The panel talks to Claude through the Agent SDK with the user's settings.
- Session ledgers stay JSON, one per session in `.claude/decisions/`, untracked:
  they are personal scratch.
- What the team shares is in git: the term list as `.claude/terms.json`, kept in
  step with `GLOSSARY.md` (see [Terms](#terms)), and lasting decisions as
  `docs/decisions/` (see [Decisions](#decisions)). T numbers and sightings stay in
  the untracked `.claude/terms.local.json`.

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
- Claude writes markdown plus these references; the panel resolves them. No raw HTML.
- Term words are found by spelling everywhere, in Claude's replies as in the user's
  messages and in documents, so a word looks the same in the editor and in the
  panel. Claude may still cite a term (`[[T1]]`), where it names it otherwise, and a
  cited term gets the same card. Hints at near matches stay in the user's messages.
- Claude cites a term by its name in the sentence (`[[hover card]]`), so the whole
  term is the link. A number (`[[T1]]`) is shown as the term's name too, since the
  card shows the number; after the name (`hover card [[T1]]`) it is dropped.
- A retired word mentioned as a word is written in inline code (`` `pop-up` ``), as
  the Stop hook asks. Inline code is a mention, not a use, so it is left as code, in
  replies and in the user's messages, as the terms server leaves it in documents.
- A reference to an item that does not exist is an error, underlined in red like
  other errors: `[[M9]]` before message 9, `[[D42]]` or `[[T42]]` with no such
  entry, `[[S5]]` with no such side discussion, `[[name]]` naming no term, and a
  ticket the tracker says does not exist. It is fixed in place when the item
  appears, earlier mentions included, without drawing the conversation again. This
  holds in a side discussion's panel too: it is sent the session's side
  discussions, so `[[S5]]` there is red until S5 is opened.
- A session written without the markup instructions, such as one run in the CLI,
  has no citations, so its messages and replies are read as the user's messages
  are: terms by spelling, and the plain forms the CLI writes (`dec 3`, `/dec 3`,
  `D3`, `T6`) as references, only where that decision or term exists, so a plain
  `D7` meaning something else is never shown as an error.
- Document references are items the project's Markdown files define, found with no
  setting: every heading, and numbered list items such as `- [ ] P13: …`. A prefix
  counts once a file has three items with it, so a stray `- Q1: …` does not start a
  kind; D, T, M and S are never taken, as the panel's own references use them. A
  declared setting was turned down: the rule below already keeps `P1` meaning a
  priority from linking, so a setting would only add setup.
- The files are the ones git tracks or would track (untracked, not ignored), else a
  walk that skips `node_modules` and build folders; up to 2000 files, none over
  512 KB. They are read in the background when the panel opens and again when one
  changes, only those that changed. A larger repo waits for the indexer.
- An item is cited as `[[P13]]` or plainly as `P13`, in replies and the user's
  messages alike, since Claude and commit messages write plan items plainly. A plain
  one is linked only where a file defines it, and only in capitals, so a `P7`
  meaning something else is never an error; `[[P99]]` with no such item is red.
  When two files define one key, the first in path order wins and its card links
  the other definitions, each opening its file at the line.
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
- An open decision's hover card has **Agree**, which records the recommendation as
  the answer, written out so the ledger reads on its own, and a text box for another
  answer (Enter records it).
- A decided decision's card offers **Change answer**: the same box, filled with the
  current answer, which it overwrites. Reopening stays `/dec reopen N`.
- Answering from a card is the same as typing `/dec N <answer>`: the command and
  `dec`'s output show in the conversation, and Claude reads them with the next
  message, so no turn is spent. In a side discussion it goes to the main ledger.
- A hover card shows once the pointer rests on a reference for 500 ms, or on a
  sidebar or outline row for 750 ms: longer than VS Code's own 300 ms, so moving
  across text or a list does not flash cards; the keyboard shows them at once.
- A hover card stays open while the pointer is over it, and typing in it pins it. A
  click anywhere else, or leaving the page, lets go of a pinned card, unless it holds
  an answer typed and not yet sent.
- While Claude thinks, a "Claude is thinking…" row sits at the end of the
  conversation, where the reply will appear. Thinking is all the time the model works
  before its next text or tool call shows; the row goes while a tool runs and comes
  back when the result goes to Claude. It shows no token count and no thinking text:
  both are reading the user would gain nothing from. It is not kept in history.
- An activity spinner near the right end of the top bar, in place of "Claude is
  working…", counts what the session has going on: Claude thinking, each tool call
  waiting for its result (an approval included), and each background task (shells,
  monitors, subagents, workflows), leaving out the ones the SDK marks as
  housekeeping. It hides when nothing runs, and keeps going after a reply while
  background tasks run. The thinking row stays in the conversation alongside it.
- The spinner's hover card lists each activity: its kind, one line of what it is
  (the command or the description), and the clock time it started ("since 14:02"),
  not a ticking timer. A background task has **Stop**, which stops that task alone.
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
- The sidebar is one webview filling HITM's activity bar container, with its own
  folding sections: Decisions, ADRs, Terms, Tickets, Side discussions. It lists the conversation whose panel
  was last active: the main one, or a session open read-only, with that session's
  ledger and the tickets it cites; a side discussion's panel counts as the main
  conversation. Focus moving to an editor keeps the list; closing the listed panel
  goes back to the main conversation. A line above the sections names the
  conversation listed ("Main conversation", or "Session 5bffda77: its title"), and a
  card's answer goes to that conversation's ledger. With no conversation open it
  offers to open one. A webview rather than VS Code's tree views, so that hovering a row
  shows the conversation's own hover card, with the same buttons and answer box; a
  tree view's tooltip cannot hold a text box. One
  webview rather than three, because a card cannot reach outside its webview and
  would be cut off in a short section. Up and Down move between rows, Enter acts.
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
- A ticket row does not open into its links: they are in its card and in **Show
  graph**. A list of links under each row was dropped for now, since the row's card
  covered them. Click opens it in the browser. Rows have no buttons, in any list:
  the card has Fetch, Show graph and Open, and in the sidebar, for a mentioned
  ticket, Go to (where the conversation cites it).
- Side discussions come last, after Tickets: an Open group, then Merged folded below,
  oldest first, each row only its number and the start of its quote ("S2: …"), as
  Decisions has. Clicking one opens it; its card has **Go to**, which scrolls the
  panel to the passage, as a mentioned ticket's card has Go to. In a session open
  read-only, opening one says to continue the session first.
- A hover card closes when the list under it scrolls, in the sidebar and the outline
  as in the conversation panel, unless something is being typed in it.
- The conversation panel, the sidebar and the ticket graph share the card code
  (`webview/cards.ts`, `webview/ticketCard.ts`, `webview/hover.ts`), so a card is the
  same wherever it shows.
- The composer takes the focus whenever a conversation panel or a side discussion
  comes to the front (opened, revealed, its tab picked), with the caret at the end
  of any draft. It does so too when a conversation starts in a panel already in
  front (New conversation, a session continued from the picker), and when a panel or
  side discussion is created. A command run from the command palette or a picker
  reveals the panel again 150 ms later: closing, the palette hands the focus back
  to the file or Output panel that had it, and VS Code then drops the webview's.
  The page takes the focus itself rather than wait for VS Code to pass it on, since
  its webview host skips that when it still holds the page as its last focus; a
  page created without the focus takes it when it arrives, within two seconds.
  Not for a panel brought back after a restart, nor when a click inside the panel
  brought it to the front: that click selects text or opens a card, and keeps the
  focus. Not in a session open read-only, which has no composer.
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
- Ctrl+C stops the turn while Claude works, as the Stop button does, from anywhere in
  the panel; Esc does too from the composer, as in Claude Code, while in the
  conversation Esc still closes a hover card. Ctrl+C on every platform, so Cmd+C
  stays copy on macOS. Text selected, on the page or in a box, makes Ctrl+C copy
  instead, since it is the copy key on Windows and Linux. While Claude is idle the
  keys do nothing: Ctrl+C does not clear the composer, as it would in Claude Code.
- The user's messages show as a band of their own colour from the panel's left edge
  to its right, as Claude Code marks them; the text stays in the reply column.
- A reply shows a paragraph at a time, each once it is finished, not word by word.
  A paragraph shows when its blank line arrives; a code fence, table or list waits
  until it is closed. Text on screen never changes and references resolve before it
  shows, so the eye keeps its place and nothing invites watching. What this buys is
  an early Stop: a long closing reply that goes wrong in its first paragraph no
  longer has to be waited out. Word by word was turned down because markdown reflows
  as it arrives, references such as `[[D` show half-made, and moving text pulls the
  eye whether or not the user would act on it; the thinking row and the spinner
  already say the session is alive.
- While a reply is still being written, the thinking row stays under the paragraphs
  shown so far: more is coming. A reply stopped part way keeps, in history too, the
  paragraphs that showed. A list ends at the first line after a blank line that
  cannot be an item or an indent, which the line's first character tells, so a list
  shows before the sentence after it is finished.
- Code fences take the editor's own colour theme. The extension finds the active
  theme's file among the installed extensions (built-in themes are extensions too),
  follows its includes and adds the user's `editor.tokenColorCustomizations`; the page
  colours fences with Shiki, which reads a VS Code theme as it is and splits code with
  the same TextMate grammars as the editor. So a fence looks as the same code does in
  an editor tab, except for the semantic colouring some language servers add there.
  Changing the theme or the customizations recolours the panels at once. A webview
  cannot read the editor's token colours itself, which is why the file is read.
- Which theme is active: the `workbench.colorTheme` setting, unless VS Code shows
  another kind of theme (light, dark, high contrast) because it follows the OS; then
  the preferred theme for that kind. If neither can be read, VS Code's default theme
  for the kind.
- Only a fence tagged with a language is coloured, in any language Shiki has, by
  name or alias (`ts`, `sh`, `py`, ...). An untagged, `text` or unknown fence stays
  plain: guessing the language colours output and prose as if they were code.
- A grammar loads the first time a fence asks for it, not with the page: the fence
  shows plain for that moment, then the conversation is drawn again. Bundling the
  common grammars up front cost about 3 MB of script on every panel open; loaded
  lazily, every language costs nothing until used. Highlight.js with colours picked from the theme was turned
  down: its tokens differ from the editor's, so the same code would still look
  different.
- Copy buttons, because selecting a long reply by hand is slow and picks up the
  rendered text, not the Markdown Claude wrote. They are hidden until the pointer is
  over what they copy (the message, the reply that holds them, the fence) or the
  keyboard reaches them, so a long conversation is not strewn with icons; they keep
  their place while hidden, so nothing moves when they show. They are muted icons
  from VS Code's own set (Codicons, inlined as SVG, so they follow the theme): the
  copy icon, and the Markdown logo for the Markdown copy, so the two under a reply
  tell themselves apart. Hovering one says what it copies; after a click it shows a
  check mark for a moment.
- Each of the user's messages has a copy button, beside its badge, which copies it
  as typed, without the `[M7]` prefix or what it carried from side discussions.
- A reply is copied by the turn: the text Claude wrote between the user's message
  (or a command sent to Claude) and the next one, its text blocks a blank line apart
  and the tool calls between them left out. One pair of buttons sits under the
  turn's last text, and moves down as the turn grows; buttons under every text block
  would put a pair under each one-line note between tool calls. The copy button
  copies the plain text the panel shows, for pasting where Markdown does not render;
  the Markdown button after it copies what Claude wrote, references such as `[[D3]]`
  as typed, for pasting where Markdown renders. The plain text has references as
  shown, list items with their bullets or numbers, a table's cells a tab apart, and a
  diagram as its Mermaid source, since a drawing has no text.
- Each code fence has a copy button in its top-right corner, outside the part that
  scrolls sideways, which copies only the code, without the fence lines. The command
  in an expanded tool row is a fence too, so it has one.
- Side discussions and sessions open read-only have the same buttons, and so do
  replies in a merged side discussion.
- A tool call shows as one line, the command's first line (or the file, the pattern),
  and expands to the whole call when clicked. A Bash call shows Claude's description
  of it, the command coloured as shell, and its output; an edit or a write what it
  changes (below); any other tool its input as plain text, a field a line, and what it
  returned. A call that returned an error has its row in red, so a failure shows
  without expanding.
- An edit or a write expands to a diff, as in Claude Code: changed lines on VS Code's
  diff colours, numbered as Claude Code numbers them (a removed line by the old file,
  the rest by the new), with three unchanged lines around each change and the code
  coloured in the file's language. A write that made a file shows its content as code
  coloured by its language, marked as a new file, not as a block of added lines. Its
  row keeps the file and adds the lines it added and removed (`+12 −3`), so the size
  of a change shows without expanding. The result text, which only says the file was
  changed, is left out unless the call failed.
- The diff is Claude Code's own patch, which the result of an edit or a write carries.
  When there is none (the call failed, is waiting for permission, or its result is
  gone) the panel works one out from the input, the old string against the new, with
  no line numbers and no counts on the row. The Agent SDK leaves the patch out of a
  transcript it reads back, so the extension reads it from the transcript file.
- Opening an edit in VS Code's diff editor is left out for now: the old file's
  content is not always in the result. Add it if the inline diff falls short.
- The output shows once the call has finished, not as it is printed, for the reason
  replies show a paragraph at a time. A row expanded while its command runs says so,
  and fills in when it ends. A background command shows what Claude Code said on
  starting it, and says it runs in the background.
- The whole output shows, in a box that scrolls past about 20 lines: no "show more"
  step. Colour codes are taken out.
- The panel's history keeps only the one line, whether the call failed and an edit's
  counts. The rest
  is read when a row is expanded: from the running session, which keeps its last 200
  calls in full, else from Claude Code's transcript of the session (a side
  discussion's own, for its calls). So history stays small, and sessions opened
  read-only, CLI ones included, expand the same way. A transcript Claude Code has
  cleaned up leaves the row with its one line.
- `/` as the first word of a message lists the skills and commands Claude Code offers
  in the folder, with the panel's own `/dec` and `/terms` added if their skills are
  missing; each row has the argument hint and the description. The list comes from a
  Claude Code process started only to ask for it: no message is sent, hooks are off
  and no transcript is saved, so it is there before the first message and costs no
  tokens. It is kept for a minute per folder and asked for again when a `/` is typed,
  so new skills show without reopening the panel.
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
- The composer stays a plain text box, drawn transparent over a layer that repeats
  its text, every character in place, with the references marked; only the marks
  show. So Up and Down, Tab, pasting and the caret work as before, and if the layer
  is ever off by a little, a tint moves, never the text. Chips, as Cursor shows them,
  were turned down: an editable rich-text box would mean redoing all of that.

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
- VS Code's own Outline view is filled only by symbol providers for text documents;
  a webview cannot feed it. So HITM adds its own view, Conversation Outline, to the
  Explorer, where the built-in Outline sits, shown only while the conversation panel
  or a session open read-only is the active tab, and outlining that one. The built-in
  one stays and says it has nothing to show; the user can collapse it.
- Cmd+Shift+O (Ctrl+Shift+O), Go to Symbol in Editor, opens the outline as a quick
  pick while either panel is active; elsewhere the key works as before.
- A topic is a phase: back-to-back turns in the same activity, merged into one row
  that shows the messages it spans ("Designing M1–M4"). The user's messages sit under
  it, each by number and first line.
- Each finished turn is labelled by the `hitm.summaryModel` model (Haiku by default),
  from the user's message, the tools Claude ran and the start of the reply, with one
  of a fixed list: designing, building, debugging, reviewing, testing, deploying,
  researching. A wrong label is harmless, since the outline never interrupts. Turns
  not yet labelled join the phase before them. Labels are kept in history. Only the
  main conversation labels turns: a session open read-only shows the labels its
  kept history has, and a CLI session's turns read "Not labelled" until it is
  continued.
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
- A setting (`hitm.sideDiscussion.context`) chooses `fork`, all of the main context at
  its last finished reply, read from the prompt cache, or `handoff`: the passage, its
  reply and a digest. Default `fork`. The passage is quoted first.
- Read-only: it can read and search but not edit or run commands that change things.
  Editing tools are off, the permission mode is always `default`, and commands other
  than `dec` and `terms` need approval.
- Its decisions go to the main session's ledger, so there is one list. A hook
  rewrites Claude's `dec` calls to `dec -s <main>`; `/dec` in the side panel runs
  against the main ledger.
- **Bring back**: a small model summarizes, the user edits, and the summary rides
  with the next main message. **Merge**: the whole side discussion goes with the next
  main message and the side discussion closes. Both are offered.
- Cost hints in approximate tokens, not money, on Discuss, Bring back and Merge;
  Merge also shows how much it grows the main context.
- Skills with a shell step (`` !`cmd` `` or a ` ```! ` block) work in side
  discussions. Claude Code cannot check the step in permission mode `default`, so the
  panel expands the skill itself: it runs each step in the project folder without
  asking, because the user typed the command, and sends Claude the skill's text with
  the output in place. `/dec` and `/terms` stay handled by the panel as above.
  Personal and project skills and commands are found; skills from other plugins
  (`plugin:skill`) still go to Claude as typed.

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

Code: split identifiers (`hoverCard`, `hover_card`) into words before matching;
check only comments and docstrings; renaming identifiers is the language's own
server's job.

**Decided**
- Near matches are hints in the user's sent messages and in documents only, not in
  Claude's replies. The Stop hook keeps exact matches.
- Near matches are found with a stemmer for English (Porter) and Russian (Snowball),
  from `@orama/stemmers`, then edit distance for typos (words of 5+ letters only). This serves our terms server and the
  panel's check of the user's messages. `terms` stems with the same two stemmers,
  rewritten in Python, so it keeps to the standard library; `test/stems.json` holds
  words and the stems Orama gives them, and a copy beside the tool's tests checks
  the Python against it.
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
- Hints use the LSP Hint level: faint dots, left out of the Problems panel, since a
  near match may be wrong. Their text says what the match looks like:
  `"hover summaries" looks like "hover summary", retired: use "hover card" (T1)`.
- Our checker is the only one, not Vale: in the editor the terms server flags
  retired words, and over the repo and in CI `terms check` does. Both match as
  `src/core/termMatch.ts` does and leave out places marked "not this idea here";
  Vale's rules cannot see those marks, and a second matcher would have to be kept in
  step. A team that already runs Vale may later get a style exported from the term
  list, as an option nothing else depends on.
- The panel's check of the user's messages uses the same matcher, so both checks
  agree: settled terms, retired words and open entries' words (with the open
  entry's card), then near matches in what those leave. Words in a `>` quote are someone else's wording and are not checked, as the
  server skips quotes, and inline code is not either. Claude's replies are read the
  same way, without hints.
- A hint in a sent message has a faint dotted underline; its card shows the hint's
  text. A sent message cannot be edited and is not a place in a file, so its card
  offers neither **Replace** nor **Not this idea here**; on an inflection of a
  retired word it offers **Retire it too**, which runs `/terms alias N -w WORD` in
  the panel, and the word is then underlined as retired.
- The term list stays `.claude/terms.json`, the source that `terms` reads and
  writes: entries keyed by their term (an open one by its recommendation), sorted,
  with no T numbers and no sightings, so a merge touches only the entries changed.
  The untracked `.claude/terms.local.json` holds this clone's T numbers and the
  sightings from conversations; the [index](#index-and-navigation) keeps where words
  appear in files. An
  entry new to a clone, from a teammate, gets the next numbers, oldest first; the
  panel numbers it the same way before `terms` runs.
- Sharing is opted into per repository: `terms` keeps the list out of git
  (`.git/info/exclude`) until `terms share`; once someone commits it, every clone
  keeps it shared. A repository where one person uses `terms` alone stays clean.
- `GLOSSARY.md` is kept in step with the list rather than generated from it,
  because a team may already keep one with its own format and rules. A template
  maps entries to the glossary's text both ways: `entry` is fixed text with the
  fields `{term}`, `{idea}` and `{retired|, }` (a list and its separator), with
  optional parts in `[...]`; `between` is the text between two entries; `after` and
  `before` are whole lines that bound the entries, needed only when the text around
  them would read as entries too; `order` says whether a new entry is sorted in or
  appended. Text before the first entry and after the last is the file's own and is
  kept as it is. Code builds a writer and a reader from them. The settings and the
  glossary's path live under `glossary` in `terms.json`, so every clone uses the
  same ones.
- `terms glossary analyze [PATH]` writes the settings, and is the only step that
  uses a model. From a shell it asks `claude -p`; inside Claude Code the session
  writes them and hands them over with `--settings`. `terms` accepts them only when
  reading the glossary with them and writing it back reproduces the file byte for
  byte, and they read at least one entry; otherwise it shows what does not fit, and
  the model revises them, up to three tries from a shell. The model may answer that
  the file is not a glossary at all, and nothing is saved. `order` is taken from the
  entries. The user sees the settings and every entry they read, and confirms before
  they are saved. With no glossary it takes the default settings without a model: a
  `##` section per settled term, so sections are
  [document references](#references-in-text), with retired words as `Not: …`; a
  glossary with no entries yet takes them too. When the team changes its style, the
  round trip fails and analyze runs again.
- `terms glossary sync` keeps both sides in step, both ways, without a model. It
  refuses a glossary that analyze has not read, since only a model can tell a
  team's entries from its other headings, and settings that no longer read it back
  or read no entries from it, so a changed style is never taken for an empty
  glossary. The local file keeps each term's base, as it was at the last glossary
  sync:
  - changed only in the list: the entry is rewritten in place, or inserted in order;
  - changed only in the glossary: the edit goes into the list, and an entry a
    teammate wrote becomes a settled term, which is how an existing glossary is
    adopted;
  - changed on both, or never synced and different: a conflict for the user;
  - removed from the glossary: the term is not dismissed without asking;
  - defined in the glossary under a word the list retires: a conflict whose only
    fix is removing it from the glossary.

  A conflict names the term in quotes and the two sides by their files
  (`terms.json` and the glossary's path), shows both versions, and spells out what
  each choice does. In a terminal it asks; otherwise it lists the conflicts and exits
  1, for CI, until `--take terms|glossary [TERM]` settles them. A field the team's
  format has no place for (retired words, say) lives only in `terms.json`. Glossary
  sync creates the glossary when there is none, runs after each change to an entry
  once the glossary has been synced, and the [indexer](#index-and-navigation) runs
  it when the glossary changes and shows the conflicts it leaves.
- The CLI keeps to those two commands for the glossary: none to write, check or
  import one separately.
- A term is identified by itself, since it is the one name for its idea. T numbers
  are local shortcuts for conversation and never go into shared files. A term left
  twice by a merge stops every `terms` command, and so CI, until one is removed.
- Our terms language server is written in TypeScript in this repository and runs in
  Node over stdio, editor-neutral, so Zed can run the same file. Each document belongs
  to the project `terms path` names for its folder; the server follows that project's
  term list and the `terms` tool's index as they change.
- It reads Markdown prose first, as `terms index` reads it: code fences, inline code
  and `>` quotes skipped, longer words matched first. So a hover and `terms where`
  agree on what counts. Comments in code come with splitting code names.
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
- Every word with a card is coloured, by kind, as semantic tokens from the same
  server, so another editor colours them too: a settled term (`hitmTerm`, teal), a
  retired word (`hitmRetiredWord`, amber like `editorWarning.foreground`) and an open
  entry's word (`hitmOpenWord`, purple). The extension ships these colours, with
  darker ones for themes named Light, and turns on semantic highlighting for
  Markdown; the user's `editor.semanticTokenColorCustomizations` override them per
  type. A change to the term list recolours open documents.
- The conversation panel colours term words as the editor does, so a word looks
  the same in a document and in a message: the same three colours, read from
  `editor.semanticTokenColorCustomizations` for the active theme, the user's
  overrides included, and sent to the panel with the theme. A retired word also
  has an amber wavy underline, as its diagnostic gives it in the editor; a hint has
  a dotted underline across the whole match in the editor's hint colour, the text
  uncoloured, in the panel and in the editor alike. VS Code would draw a hint as
  three dots under its start, so its client keeps the server's near-match hints
  from VS Code's diagnostics and draws them itself, as that underline with the
  hint's text on hover; Ctrl+. still sends them to the server for their quick
  fixes. Another editor gets the hints as the server sends them. A cited open entry (`[[T6]]`) is purple like its
  words, and a term's status takes the same colours on its card and in the sidebar
  and outline: purple while open, teal once settled.
- The panel's cards say what the editor's hover says, in the same words, from the
  same functions (`src/core/termMatch.ts`): `Not:` for a settled term's retired
  words, `Other words:` for an open entry's, `"pop-ups" is retired: use "hover card"`
  on a retired word, and how many places in how many files its words appear in,
  read from the `terms` index. Only the panel's card for an open entry has the box
  to settle it, which lists the other words to pick from.
- The panel's card is the look both follow. In VS Code the editor's hover card is
  drawn the same way (`src/core/hoverCard.ts`): the same blocks in the same order
  and words, in the HTML a hover accepts when trusted, which is spans with a
  colour, a background, inline-block and a radius, and `command:` links. Status is
  a pill with a tinted fill, in the panel too, since a hover draws no borders, in
  smaller text as the panel's badge; the name sits close under the head and the
  grey lines close together, as in the panel. The buttons and the pill are the
  panel's drawn as SVG images (a hover cannot pad a span), written to the
  extension's storage and wrapped in links with the label as alt text; VS Code
  serves `.svg` files from any folder. Their colours and font are the ones VS Code
  gives the panel's page, overrides included, which the page reports; until it
  does, the theme file's, with the colours it leaves out filled in as VS Code fills
  them (a secondary button's text from `foreground`, its fill from
  `list.hoverBackground`), so the two match before a panel opens. An image cannot measure its text, so the page also
  reports how wide the pills' and buttons' labels are in its font; other labels
  are estimated with a margin. The pill is centred on the text beside it. The
  panel's badge has the pill's padding, 1px by 7px. They run the same actions: Go to definition, Find references,
  **Settle…** on an open entry (a pick list of its words, or a term typed in, as
  there is no text box), and **Retire it too** on a near match. VS Code's client
  asks the server what the card shows (`hitm/cardAt`; a near match's hint carries
  it), so the server's own hover stays Markdown and Zed shows that.
- Teammates without the `terms` tool get the terms through the project `CLAUDE.md`,
  which imports `GLOSSARY.md`, and `AGENTS.md`, which points to it. To change a term
  they edit `GLOSSARY.md`, and the next glossary sync takes it into the list.
- `terms` adds the import when the project first has a glossary it keeps: the glossary
  sync that creates the file, or `terms glossary analyze` adopting a team's glossary
  (not relearning the style of one already adopted). It adds `@` and the glossary's
  path when neither `CLAUDE.md` nor `.claude/CLAUDE.md` imports it, making `CLAUDE.md`
  when the project has none, and a line pointing to the glossary to an `AGENTS.md`
  that exists, since that file cannot import; it never makes one. Later syncs, which
  the indexer runs on every change, leave both files alone, so an import someone
  took out stays out.
- The SessionStart hook still gives Claude the settled terms when `CLAUDE.md`
  imports the glossary: its list always has the retired words, which the Stop hook
  checks replies for, and the open entries, while a team's glossary may have no
  place for retired words.
- The terms server flags each retired word in open Markdown documents as a
  diagnostic: `"pop-up" is retired: use "hover card" (T1)`. Only open documents, so
  the Problems panel does not list every retired word in the repo; `terms check`
  covers the repo. A term and an open entry's words are not flagged.
- Its quick fixes are its own, so another editor gets them too. **Replace** writes
  the term, capitalised when the word started with a capital (`Pop-up` becomes
  `Hover card`) and plural when the word reads as an English plural (ends in `s`,
  not `ss`, `us` or `is`), so `pop-ups` becomes `hover cards`; other languages get
  the term as written. **Not this idea here** runs `terms rm N @ path:line:col --text -`
  with the open document's text on stdin, so it works with unsaved edits; a mark
  made in a sentence that is never saved lapses, as after a rewrite.
- On a hint, **Replace** writes the term for a retired word, and otherwise puts the
  misspelt part right (`diagarm` becomes `diagram`). **Retire it too** comes only
  on an inflection, titled `Retire "pictures" too, for "diagram" (T2)`, so it says
  what it does: it runs `terms alias N -w WORD @ path:line`, with a capital that
  only starts a sentence made small, and the form becomes a retired word, matched
  exactly by the server, `terms check` and the Stop hook. A typo is not retired, so
  the shared list holds no misspellings. **Not this idea here** marks the
  text as written (`terms rm N @ path:line:col -w TEXT`), since it is not one of
  the entry's words; the mark keeps that text as its word, and the server leaves
  out a near match whose text and surrounding words a mark names.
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
- Until the record exists, decided decisions are written into this file by hand.

**Decided**
- Lasting decisions are markdown files in git, one per decision, named by timestamp
  and slug, plus an index generated from them. Readable without any tool;
  hand-written files count, and HITM never requires a field only it writes.
- The id is the creation time in UTC with seconds (`20261106-214612`): anyone can
  write it without tools, and files sort in order. The slug is for people browsing
  and is not part of the id. `dec index` reports a repeated id (`--check` fails on
  it, for CI), and the first file's card names the other file.
- A ledger decision has three states, one word each, and each action takes its
  word from the state it leads to: a decision is **open**; you **decide** it and it is
  **decided**; you **promote** it to an ADR and it is **promoted**. The ledger, the
  `dec` listing, cards and the sidebar (Open, Decided, Promoted) use these words and
  no others. An ADR has its own states: active and replaced.
- When a decision is decided, Claude proposes promoting it and the user confirms with
  one click (`dec promote N` in the CLI). `/dec sync` lists decided decisions not yet
  promoted. Teammates without the tools write the file by hand, and new decisions are
  reviewed in PRs like code.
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
- `/dec sync` names the decided rows, not yet promoted, and Claude says which it
  would promote; the ledger has no "this session only" state.
- `--replaces ID` writes the new ADR and sets the old one's status to `replaced by`
  the new id, adding front matter to a file without it; an ADR already replaced is
  refused. When a new decision conflicts with an active ADR it does not replace,
  Claude says so instead of promoting it. A promoted row's answer and text cannot be
  changed, nor the row reopened: `dec` refuses and says to promote a new decision
  that replaces the ADR.
- The project's `CLAUDE.md` imports the generated index (`@docs/decisions/INDEX.md`),
  so any agent session sees the titles, with or without HITM or the `dec` plugin;
  full text is read from the files on demand. `dec promote` adds the import when
  neither `CLAUDE.md` nor `.claude/CLAUDE.md` has it (making `CLAUDE.md` in a project
  without one), so the first real ADR brings it, in the same commit. `dec index`
  never touches these files: the editor runs it whenever ADR files change, and a
  checkout whose ADRs are only test files must not gain an import.
- `AGENTS.md`, read by other agents, cannot import a file, so `dec promote` adds a
  line pointing to the index instead, and only to an `AGENTS.md` that exists: it
  never makes one.
- `dec promote` belongs in the `dec` tool, so it works from the CLI; HITM adds the
  button, hover cards and the sweep.
- `INDEX.md` is written by `dec index`, in the `dec` tool, so it works from the CLI
  and for teammates without HITM; the editor runs it when what the decision files say
  changes (an id, file, title, topic or status), and the tool leaves a current index
  alone. `dec index --check` writes nothing and fails when the index is out of date.
  It reads the checkout it runs in, a worktree's own folder included.
- `INDEX.md` stays short, since `CLAUDE.md` imports it: the active decisions grouped
  by topic (those without one under Other), each one line with its id linked to the
  file and its title, then the replaced ones in a short list naming what replaced
  each.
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
- In code, references count in comments only, every kind a Markdown file has but
  term words: decisions (`[[adr:id]]`, and `ADR id` where the file exists), tickets
  and issues, files that exist, plan items and headings. A bare `#12` stays out, as
  in Markdown, and term words wait for code names to be split (P29). The terms
  server finds comments from each language's syntax (`//` and `/* */`, `#`, `--`,
  `<!-- -->`, and so on), skips string literals so that `"http://x"` is not taken
  for one, and counts Python's docstrings as comments; inside a comment it reads as
  in Markdown, so inline code is a mention. A string is not prose: an import's path
  is not a link. In a language whose comments it does not know, only decisions
  count, anywhere in the file, since their form is specific enough. A commit
  message, in the box or in `COMMIT_EDITMSG`, is read whole.
- Each gets the card it has in Markdown, F12 (a ticket's opens its page), and Cmd+click
  on a ticket. They are coloured as in
  Markdown: the link colour, a ticket bold, or the error colour with a wavy underline for a
  missing one. Not as semantic tokens, which the server registers for Markdown
  alone so that a language keeps its own colours: VS Code's client asks the server
  for them with a request of its own and draws them as decorations. The commit
  message box takes no decorations, so it is not coloured.
- No CodeLens over code that cites a decision: it would repeat what the coloured
  citation and its card already say. A lens earns its place where it says what the
  line does not: an ADR's places in code (P40).
- No lens from git blame over lines whose last commit cites a decision (P88,
  dropped). Most code is written by Claude, which can cite the decision in a
  comment where the code carries it out; that citation reaches every reader and
  tool, and gets its card and colour (P89), where a commit message is seen only by
  those who blame the line, and is lost when a later commit touches it.
- So Claude is told to cite the ADR it carries out in a comment just above the
  code that carries it out (P90): `ADR id` and a short clause on what it requires
  there, `// ADR 20261204-153000: the composer has the focus when the panel opens.`
  The clause keeps the comment readable where the card is not shown (GitHub, a
  review, `grep`); the card still says whether the ADR stands. Once where the code
  carries it out, not on every line near it; when Claude changes such code it keeps
  the comment, its clause true to the code. Only ADRs: a ledger row belongs to one
  session and has no file.
- The `dec` plugin tells Claude this at session start (`adr-rule.md`), only in a
  checkout with ADRs in `docs/decisions/`, so terminal sessions get it as well as
  the panel's, and projects without ADRs are not told about them. It is not in
  HITM's markup prompt, which only the panel's sessions get.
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
- The repo index lives in the `terms` tool, so Claude and teammates get it without
  the editor and the matching rules exist once: `terms index` finds where the words
  of every entry that is not dismissed appear, and `terms where "hover card"` (a
  number, a term or any of its words) lists them as `path:line`, retired words
  marked, so Claude asks it instead of grepping. It reads the project's Markdown
  files (tracked or not ignored, from `git ls-files`), prose only, as `terms check`
  reads it; comments in code come later, with the terms language server. Longer
  words match first, so `view` does not count inside `feature view`.
- The cache is local (`.claude/terms.index.json`, excluded from git, never
  committed): each file keeps its size, time, hash and hits, so a run reads only the
  files that changed, and a change to the entries' words starts it over. It replaces
  `terms check` and `terms seen … @ file:line` for files in the project.
- The editor runs `terms index` when a panel opens the project and again when a
  Markdown file or the term list changes, one run at a time. A status bar item shows
  "Indexing terms" only while a run takes longer than a second.
- Once a glossary sync has run, `terms index` runs it again when `GLOSSARY.md` or
  `terms.json` changed since the last index, so an edit made by hand reaches the
  list without anyone running `terms`. The conflicts it leaves, or why it could not
  run, are kept in the index with each way to settle them, in the tool's words. The
  editor shows them as diagnostics on the glossary's entries (a conflict with no
  entry there, or a sync that could not run, on the first line), so the Problems
  panel counts them and no status bar item is needed. Each way to settle a conflict
  is a quick fix that runs `terms glossary sync --take terms|glossary TERM`.
- Document items (numbered items, headings) stay with the editor's own Markdown
  reader, apart from the term index, since they are not about terms.
- "Not this idea here" marks are judgments, not data, so they are shared with the
  term list: a mark lives in `.claude/terms.json` under its entry (`not_here`), goes
  into git with the same `terms share` opt-in, and a place marked once stays marked
  for the team.
- A mark covers one place, not a whole file. It names the file, the entry's word and
  the words around it on its line (up to four on each side, code blanked as prose is
  read), not a line number: it follows the line when lines above it move, and lapses
  when that sentence is rewritten, since the meaning may have changed. Two places
  with the same words around them are both covered, and the command says so.
- A marked place drops out of everything that counts uses: `terms check`, the index
  and `terms where`, and in the editor the hover card, the colour, find references
  and the card's count. The Stop hook reads Claude's replies, which are not places in
  files, so marks do not apply there.
- `terms rm N @ path:line` marks a place (`:COL` picks one of several words on the
  line); `terms reopen N @ path:line` takes it back, and `terms reopen N @ path`
  takes back every mark of N in that file, including ones whose words have changed.
  `terms N` lists the marks with the lines they cover now, or says one no longer
  matches. Removing a word from an entry drops its marks. Claude marks a place only
  when the user says the word means something else there.
- The indexer also reads the project's local transcripts
  (`~/.claude/projects/<project>/*.jsonl`): the user's messages and Claude's replies,
  not tool output. Results stay local; transcripts are never shared automatically.
- A term or decision records its origin as session id + message id, filled in by
  `terms propose`, `dec add` and HITM, plus a short gist quoted from the conversation
  so it stands alone for teammates without the transcript.
- **Open session** lists the project's sessions, from the panel and the CLI, newest
  first, without side discussions. Opening one at a message is a single internal
  entry point that the session link, Go to origin and conversation search all use.
- A session that is not the main conversation opens read-only in its own panel
  beside the main one: the panel's history when it kept one, otherwise the
  transcript (the user's messages numbered as typed, Claude's replies, a line per
  tool call). **Continue this session** makes it the main conversation, and the
  conversation it replaces is kept for the picker, as one New conversation replaces is.
- Continue resumes the same session id, so the ledger and M numbers carry on. When
  the transcript changed in the last few minutes, a terminal may still have it open
  and two writers would garble it, so Continue forks the session, copies its ledger,
  and says why in the conversation.
- The panel sends each message under its entry's id, so a link to a message the
  panel sent finds it in the transcript and in the panel's history alike.
- `vscode://local.hitm-ide/session/<id>?message=<uuid>` opens that transcript
  read-only in the panel at the message, CLI sessions included; it works from any
  file, the terminal or a browser. The panel offers Continue this session, and
  Discuss to fork a side discussion from that point. M numbers stay per session; a
  message in another session shows as "M7 in cdf890cd".
- Claude Code deletes transcripts after `cleanupPeriodDays` (30 by default), so HITM
  copies a transcript into a local archive once a term or decision names it as its
  origin. Other transcripts are cleaned up as usual.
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
- A Markdown file gets hover cards for the forms the panel reads in a reply:
  document references (`[[P13]]`, a plain `P13` where a file defines it,
  `DESIGN.md#outline`, a link to a heading), ticket keys, `owner/repo#12` and issue
  links, and file paths that exist, beside the file first, as a Markdown link reads
  them, else in the project. Fenced code is code; inline code counts only when it is
  wholly a path or a heading, as in the panel. The terms server finds them, with the
  panel's rules, so another editor gets them too; VS Code's client draws each card
  as the panel's.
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
- They are coloured as the panel colours them, in the theme's colours: a plan
  item, a heading or a file in the link colour, a ticket in it and bold, a missing
  item in the error colour with a wavy underline. A term word inside a reference
  takes the reference's colour. The terms server sends them as semantic tokens of
  their own types; a token's colour cannot name a theme colour, so VS Code's
  client takes them out and draws them as decorations, and another editor colours
  the tokens its own way.
- F12 and Ctrl+click open a document reference at its line and a file at its line;
  on a ticket they open its page in the browser, as a click in the panel does.
  Ctrl+click on a ticket is a document link from the server, so other editors get
  it too. F12 is HITM's own command, in Markdown and in code (P89), which opens a ticket and otherwise
  goes to the definition: a definition provider cannot open a browser, since VS
  Code also asks it while Ctrl is held over a word.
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
- One markdown file per ticket in `.claude/tickets/`, local and never committed (the
  folder carries its own `.gitignore`). The tracker stays the source of truth; a copy
  in git would go stale.
- Records are filled two ways. When Claude calls a tracker's MCP tool with exactly one
  key, the panel keeps the result, read into the record's shape by the summary model
  with no tools. A key never fetched is fetched in the background by a small Agent SDK
  query on the summary model: ToolSearch only, so the tracker's tools are found
  without loading every MCP schema (about 40k tokens, mostly cached, instead of
  130k+); only tools named like reads are allowed; the user's hooks are off.
  Automatic fetches happen only for keys whose prefix is listed in
  `hitm.ticketPrefixes`; any other key has **Fetch** in its card. History read back
  when the panel opens records citations but fetches nothing.
- A record holds the tracker's fields (title, status, type), a gist of one or two
  sentences from the summary model, the tracker's links, and where the key was cited
  (session, entry, message number, a short quote). Citations are kept in the record,
  not left to the transcript index, because Claude Code deletes transcripts.
- Links are the tracker's own: issue links, parent and subtasks (linked PRs once
  GitHub is read). Commits and decisions that cite a key are looked up live, not
  stored. Two keys in one message are not linked.
- A linked ticket never fetched gets a stub: its title, status and type from the
  neighbour's response, and the link back, marked as learned via that neighbour. It is
  fetched in full only when cited in a conversation (the rules above), on **Fetch** in
  its card, or on **Expand** in the graph; never because a neighbour was fetched.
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
- **Show graph** opens a Mermaid flowchart of the ticket's links two hops out, drawn
  from the records alone: opening it fetches nothing. Colour is a rough status
  category (to do, in progress, done); a dashed box is a stub. Clicking a box shows its
  card, with **Expand** on a stub and **Centre here**.

- GitHub and GitLab issues are tickets too. The host comes from the workspace's
  `origin` remote: github.com is read through `gh`, a GitLab host `glab` is logged in
  to through `glab`. Neither costs tokens; the summary model then writes the gist from
  the title, status and body, with no tools. Every cited issue is read automatically.
- Reference forms: `owner/repo#123` (`group/subgroup/project#123` on GitLab) and links
  to an issue, pull request, merge request or epic always count. A bare `#123` means
  origin's repository, and is shown as an issue only once the host says it exists:
  until then it reads as text, and a `#2` that is a step or a colour is never recorded.
  GitLab adds `!123` and `group/project!123` for merge requests. A short form always
  means origin's host; only a full link points at another one.
- An issue's key names its host (`github.com/owner/repo#123`, `host/group/project!45`,
  `host/group&6` for an epic), so every form cites one record; it is shown short:
  `#123` in origin's repository, `owner/repo#123` on its host.
- Links kept: on GitHub the parent, sub-issues and the pull requests that close it;
  on GitLab the epic as parent, related issues, and the merge requests that close it.
  Pull and merge requests get records too, with their status (open, draft, merged,
  closed) and the issues they close. Status is Open or Closed, with the reason when it
  was not planned or a duplicate.
- An epic's children are not in the epic's own response, so they are listed only on
  request: **List children** on an epic's card, in the conversation panel, the sidebar
  and the graph. A tracker's epic is searched through its MCP tools in a query like a
  fetch, with its cost on the button; a GitLab epic's issues and child epics are read
  through `glab`, with no tokens. GitHub needs no button: sub-issues come with the issue.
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
- Diagrams are Mermaid text with boxes bound to terms: a bound box gets the term's
  hover card, and renaming the term updates the diagram. Text, because Claude edits it
  cheaply; Mermaid, because it is built in and GitHub shows it. D2 can be added later
  if large architecture diagrams become common.
- A box names its term with `[[hover card]]` in its label, as replies cite terms, so a
  box is bound only where Claude means the term. It is drawn as the name; `[[T1]]`
  works in the panel too, but shared files use the name, as T numbers stay local. On
  GitHub the brackets show; that is the price of one form everywhere, and of a rename
  being a plain text edit.
- Any `[[…]]` reference works in a label and resolves as it does in text; one naming
  nothing is an error. `A[[Load]]`, right after a node id, is Mermaid's subroutine box
  and is left alone.
- A box whose whole label is one reference shows its card anywhere on the box, and a
  click pins it; a reference among other words in a label is marked on its words only.
  A click elsewhere on a wide diagram still switches it between fitted and full size.
- Renaming a term updates diagrams through the rename itself (P28): the label is plain
  text, so the rename needs nothing diagram-specific.
- HITM does not draw `.mmd` files. Drawing one beside its text is what Mermaid
  extensions already do; what HITM would add is hover cards on boxes that cite terms,
  which matters only if diagrams live in `.mmd` files full of term references. Claude's
  diagrams arrive as fences in replies, which the panel draws, and diagrams kept in the
  repository sit in Markdown files, where GitHub draws them. A second webview for this
  did not pay for itself.

## Knowledge state

- Assumptions as tracked items: the `/brief` skill already splits facts into known,
  assumed and unknown. Stored assumptions would show what breaks when one is false.
- Bring `/brief` pages into the panel; `/brief` stays the heavier mode for big topics.

## Portability

Keep the terms server and the panel page editor-neutral. Zed extensions cannot draw
panels or webviews today; they can use language servers, so the terms server works
there as is.
