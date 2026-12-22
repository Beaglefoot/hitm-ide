// Shapes shared by the extension host and the webview.

import type { CodeName } from "./codeNames.ts";
import type { FileSection } from "./fileItems.ts";
import type { CardLook } from "./hoverCard.ts";
import type { EditorTheme, TermColors } from "./theme.ts";
import type { CommandInfo, Completion } from "./complete.ts";
import type { IssueContext } from "./issues.ts";

export type TermStatus = "open" | "settled" | "dismissed";

/**
 * Where a term was coined, a decision settled or a ticket first cited (P41): the
 * session and the message in its transcript, and a gist quoted from it that stands
 * in when the transcript is gone. An old ADR names only the first 8 characters of
 * its session, and the number its decision had in that session's ledger.
 */
export interface Origin {
  session: string;
  message?: string;
  gist?: string;
  /** What it is the origin of, as the note where Go to origin lands names it: `ADR 20261217-145538: Cards go in the panel`. */
  of?: string;
  /** An old ADR's decision number in its session's ledger, for finding where it was settled. */
  number?: number;
}

export interface TermEntry {
  id: number;
  status: TermStatus;
  idea: string;
  rec: string;
  term: string;
  words: string[];
  /** Places in the project's files where a word of this entry means something else, shared in the term list. */
  notHere?: NotHere[];
  /** How many places in how many of the project's files (Markdown, and code comments) its words appear in, from the `places` index. */
  spread?: { places: number; files: number };
  /** The message it was proposed in, as `terms propose` recorded it. */
  origin?: Origin;
}

/**
 * A "not this idea here" mark: a word of an entry at one place in a project file,
 * known by the words around it on its line, so it follows the line when lines move
 * and lapses when the sentence is rewritten.
 */
export interface NotHere {
  /** The file, relative to the project, with `/` separators. */
  path: string;
  /** The entry's word there. */
  word: string;
  /** The text matched with up to four words on each side, as `terms` records it. */
  near: string;
}

/** Open; you decide it and it is decided; you promote it to an ADR and it is promoted (P33). */
export type DecisionStatus = "open" | "decided" | "promoted";

export interface Decision {
  id: number;
  status: DecisionStatus;
  text: string;
  rec: string;
  answer: string;
  /** A promoted decision's ADR id (`dec promote`, P33). */
  adr?: string;
  /** The message it was settled in, as `dec` recorded it. */
  origin?: Origin;
}

/**
 * An item a project's Markdown file defines, for a document reference: a heading,
 * or a numbered list item such as `- [ ] P13: …`.
 */
export interface DocItem {
  /** P13, or the file and the heading's anchor: DESIGN.md#outline. */
  key: string;
  /** The file, relative to the project, and its full path. */
  file: string;
  path: string;
  /** Where it is defined, from 1. */
  line: number;
  /** The item's text, or the heading. */
  text: string;
  /** A checklist item: ticked or not. Absent for other items and headings. */
  done?: boolean;
  /** The items it cannot start without, from `(needs: P26, P39)` at its end, which `text` leaves out. */
  needs?: string[];
  /** The heading an item sits under; for a heading, the start of its first paragraph. */
  context?: string;
  /** Other places that define the same item key; this one came first. */
  also?: Array<{ file: string; path: string; line: number }>;
  /** A lasting decision, a file in docs/decisions/ keyed adr:<id> (P32): what its front matter says. */
  decision?: DecisionRecord;
}

/** A decision file's id and front matter; every field but the id may be missing from a hand-written file. */
export interface DecisionRecord {
  /** The creation time in UTC: 20261106-163402. */
  id: string;
  /** As written: active, replaced by 20261201-090000, or anything else; active when absent. */
  status: string;
  /** Its status says it was replaced (or superseded). */
  replaced: boolean;
  /** The id of the decision that replaced it, when the status names one. */
  replacedBy?: string;
  date?: string;
  topic?: string;
  /** The message it was settled in, from its `origin:` and `gist:` lines. */
  origin?: Origin;
  /** The message each `## Amended` section was settled in, from its `origin:` line. */
  amendments?: Origin[];
}

/** What the panel knows about the project's terms and this session's decisions. */
export interface Snapshot {
  sessionId: string;
  /** The folder Claude works in; the term list and ledger belong to its project. */
  project: string;
  /** True when VS Code has no folder open and the panel fell back to the home folder. */
  noFolder?: boolean;
  terms: TermEntry[];
  decisions: Decision[];
  /**
   * Items the project's Markdown files define. The extension sends them on their
   * own (ToWebview "documents"); the page keeps them here, so markup reads them
   * with the terms and decisions.
   */
  documents?: DocItem[];
}

/** A field of a ticket and where it was learned: "fetch", "claude", or the neighbour's key. */
export interface TicketField {
  value: string;
  at: string;
  via: string;
}

/** What the page shows about a ticket in its hover card. */
export interface TicketCard {
  key: string;
  /** How the key is shown: #12 for an issue in the origin repository; the key itself otherwise. */
  label?: string;
  url?: string;
  title?: TicketField;
  status?: TicketField;
  type?: TicketField;
  /** When the ticket itself was fetched; a stub has none. */
  fetched?: string;
  missing?: boolean;
  gist?: string;
  links: Array<{ kind: string; key: string; label?: string }>;
  /** An epic's children, when they were listed on request. */
  children?: Array<{ key: string; label?: string }>;
  childrenListed?: string;
  /** How many children the tracker has, when it is more than were listed. */
  childrenTotal?: number;
  /** How many places cite it. */
  cited: number;
  /** Its first citation that its record still keeps. */
  origin?: Origin;
  fetching: boolean;
  /** Its children are being listed. */
  listing?: boolean;
  /** What List children costs, for an epic whose children can be listed. */
  listCost?: string;
  /** What Fetch costs, when it is not the tracker's lookup: a GitHub or GitLab issue's gist. */
  fetchCost?: string;
}

export interface MarkupSettings {
  ticketUrl: string;
  ticketPrefixes: string[];
  /** The GitHub or GitLab repository origin points at, and the hosts a link may name; absent outside a repository. */
  issues?: IssueContext;
  /**
   * The keys with a ticket record, which count as tickets whatever their prefix. Not
   * sent to the webview, which keeps its own from the records it is sent.
   */
  recorded?: ReadonlySet<string>;
}

/** The kinds of work a turn can be, for the outline. */
export const PHASES = ["designing", "building", "debugging", "reviewing", "testing", "deploying", "researching"] as const;
export type PhaseKind = (typeof PHASES)[number];

/** A phase's name in the outline: "Designing", or that it has no label yet. */
export const phaseTitle = (phase?: PhaseKind) => (phase ? phase[0].toUpperCase() + phase.slice(1) : "Not labelled yet");

export type EntryKind = "user" | "assistant" | "tool" | "status" | "error" | "command";

/** One item in the conversation as the panel shows it. */
export interface Entry {
  id: string;
  kind: EntryKind;
  text: string;
  /** Tool name, for kind "tool". */
  tool?: string;
  /** A tool call that returned an error, for kind "tool". */
  failed?: boolean;
  /** Lines an edit or a write added and removed, for kind "tool", once it has. */
  added?: number;
  removed?: number;
  /** What a slash command printed, for kind "command" run by the panel. */
  output?: string;
  /** Message number (M1, M2, ...), for the user's messages. */
  n?: number;
  /** What a user message carried from side discussions. */
  attached?: Attachment[];
  /** The kind of work the turn this user message started was, once labelled. */
  phase?: PhaseKind;
  /**
   * Read from a transcript written without the panel's markup instructions, as in
   * the CLI: references come in plain forms (dec 3, D3, T6) and terms are not cited.
   */
  unmarked?: boolean;
}

/** A tool call in full, for the row that expands under it. */
export interface ToolDetail {
  tool: string;
  /** Bash: the command, Claude's description of it, and whether it runs in the background. */
  command?: string;
  description?: string;
  background?: boolean;
  /** Edit and Write: what they change, in place of the input. */
  edit?: EditDiff;
  /** Any other tool: its input as plain text. */
  input?: string;
  /** What the tool returned, once it has. */
  output?: string;
  failed?: boolean;
  /** No result yet, in a session running in this window. */
  running?: boolean;
  /** No result in the transcript: the call was stopped, or runs in another process. */
  unfinished?: boolean;
}

/** A run of changed lines and the unchanged ones around them, as Claude Code's patch has it. */
export interface DiffHunk {
  /** Where the run starts in the old file and in the new one, from 1; 0 when not known. */
  oldStart: number;
  newStart: number;
  /** Each line marked " " (unchanged), "-" (removed) or "+" (added). */
  lines: string[];
}

/** What an edit or a write changes in a file. */
export interface EditDiff {
  file: string;
  /** A write's content, shown as code: the file it made, or, with no patch, what it was given. */
  content?: string;
  /** The write made the file. */
  created?: boolean;
  hunks: DiffHunk[];
  /** Worked out from the call's input, as Claude Code's patch is missing: no line numbers. */
  computed?: boolean;
}

/** Something a session has going on, counted by the activity spinner and listed in its hover card. */
export interface Activity {
  /** "thinking", a tool call's id, or a background task's id. */
  id: string;
  /** thinking, shell, subagent, monitor, workflow, or the tool's name. */
  kind: string;
  /** What it is: the command, the file, the task's description. Empty for thinking. */
  text: string;
  /** When it started, in milliseconds since the epoch. */
  since: number;
  /** A background task, which can be stopped on its own. */
  background?: boolean;
}

export type SideMode = "fork" | "handoff";

/** A side discussion about a passage of the main one. Numbered S1, S2, ... */
export interface SideInfo {
  id: number;
  /** The main-discussion entry the passage was selected in. */
  anchorId: string;
  quote: string;
  mode: SideMode;
  status: "open" | "merged";
  /** Messages so far, the user's and Claude's. */
  messages: number;
  /** The side discussion's entries, sent only for merged ones (shown folded in the main). */
  entries?: Entry[];
  /** The user's messages in it, S1.M1 on, for their cards in every panel. */
  said: MessageGist[];
}

/** One of the user's numbered messages, clipped, with the start of its answer: what its card shows. */
export interface MessageGist {
  n: number;
  text: string;
  answer?: string;
}

/** Text from a side discussion waiting to go out with the next main message. */
export interface Attachment {
  sideId: number;
  kind: "summary" | "merge";
  text: string;
}

/** Cost hints shown on buttons, already worded, such as "~12k tokens". */
export interface Costs {
  discuss?: string;
  bringBack?: string;
  merge?: string;
}

/** A session opened read-only from the picker: not the main conversation. */
export interface SessionHead {
  id: string;
  title: string;
  /** "panel" when the panel has its history; otherwise read from Claude Code's transcript, or the origin archive's copy (P43). */
  source: "panel" | "transcript" | "archive";
}

export type View =
  | { kind: "main" }
  /** OF: the session a side discussion forked from, when it is one open read-only rather than the main conversation (P42). */
  | { kind: "side"; side: SideInfo; of?: string }
  | { kind: "session"; session: SessionHead };

export type ToWebview =
  /** The panel came to the front: the page puts the cursor in the composer, unless a click inside it did that. */
  | { type: "focusComposer" }
  | {
      type: "init";
      view: View;
      entries: Entry[];
      snapshot: Snapshot;
      settings: MarkupSettings;
      busy: boolean;
      activity: Activity[];
      sides: SideInfo[];
      attachments: Attachment[];
      costs: Costs;
      documents: DocItem[];
    }
  | { type: "entry"; entry: Entry }
  | { type: "snapshot"; snapshot: Snapshot }
  /** The items the project's Markdown files define, whenever one of them changes. */
  | { type: "documents"; items: DocItem[] }
  | { type: "busy"; busy: boolean }
  | { type: "activity"; activity: Activity[] }
  /** A guess at the user's next message, shown in the empty composer. */
  | { type: "suggestion"; text: string }
  | { type: "clear" }
  /** For each name the webview asked about: the path to open, or null when no such file. */
  | { type: "files"; found: Record<string, string | null> }
  | { type: "sides"; sides: SideInfo[]; view: View }
  /** For a side panel: the main conversation's messages, so [[M7]] there has a card (ADR 20261218-170606). */
  | { type: "mainMessages"; messages: MessageGist[] }
  | { type: "attachments"; attachments: Attachment[] }
  | { type: "costs"; costs: Costs }
  /** What is known about tickets, and what a fetch costs, worded ("~41k tokens"). */
  | { type: "tickets"; tickets: TicketCard[]; fetchCost: string }
  /** Scroll to an entry and flash it, such as where a decision was raised. */
  /**
   * Scrolls to an entry and flashes it; with side, to that side discussion's passage
   * in it. With note, a band above it says why (P41); an empty entryId puts the band
   * at the start.
   */
  | { type: "reveal"; entryId: string; side?: number; note?: string }
  /** Bring back is writing its summary. */
  | { type: "working"; label: string | null }
  /** The model the session runs on, for the top bar; null when it is not known. */
  | { type: "model"; model: { id: string; name: string } | null }
  /** The editor's colour theme for code fences, null leaving them plain; and the colours term words take in the editor. */
  | { type: "theme"; theme: EditorTheme | null; terms: TermColors }
  /** The skills and commands `/` completes. */
  | { type: "commands"; commands: CommandInfo[] }
  /** Files and folders matching what the composer asked for with `@`; id is the request's. */
  | { type: "fileCompletions"; id: number; items: Completion[] }
  /** A tool call in full, as the page asked; null when neither the session nor a transcript has it. */
  | { type: "toolCall"; id: string; detail: ToolDetail | null }
  | CodeNamesMessage;

/** The code names that hold term T<id>'s words (P93), as the page asked, for its card. */
export type CodeNamesMessage = { type: "codeNames"; id: number; names: CodeName[] };

/** To the sidebar page: the open conversation's lists; open is false when no conversation is open. */
export type ToSidebar = {
  type: "state";
  open: boolean;
  /** Which conversation the lists are for: the main one, or a session open read-only. */
  title: string;
  snapshot: Snapshot;
  /** Keys this conversation cites, newest first. */
  ticketKeys: string[];
  /** Keys linked from those but never cited in this conversation. */
  unmentionedKeys: string[];
  /** The project's ADRs: those this conversation cites, newest citation first, with the message that last does; then the rest. */
  adrs: { cited: Array<{ key: string; entryId: string }>; uncited: string[] };
  /** The decision files the ADR rows and their cards read. */
  decisionFiles: DocItem[];
  sides: SideInfo[];
  tickets: TicketCard[];
  fetchCost: string;
  ticketUrl: string;
  /** The colours term words take in the editor. */
  termColors: TermColors;
  /** The file whose tab has the focus, and what it holds (P96); null while a conversation's tab has it, whose lists show then. */
  file: FileSection | null;
};

/** From the sidebar page: what its cards send, as in the conversation, and its own rows' actions. */
export type FromSidebar =
  | FromWebview
  | { type: "openConversation" }
  | { type: "revealDecision"; id: number }
  | { type: "revealTicket"; key: string }
  | { type: "revealSide"; id: number }
  /** Go to on a cited ADR's card: the message that last cites it. */
  | { type: "revealEntry"; entryId: string };

/**
 * Something a message's turn brought in: a decision raised, a term proposed, a ticket
 * first cited, a side discussion started on a passage of it.
 */
export interface OutlineItem {
  kind: "decision" | "term" | "ticket" | "side";
  /** D3, T7, PLT-123 or S2. */
  key: string;
  /** Where it came up. */
  entryId: string;
}

export interface OutlineMessage {
  n: number;
  entryId: string;
  /** The message's first line. */
  text: string;
  items: OutlineItem[];
}

/** Back-to-back turns in one kind of work; unlabelled while its first turn has no label yet. */
export interface OutlinePhase {
  phase?: PhaseKind;
  messages: OutlineMessage[];
}

/** To the outline page: the open conversation's outline; open is false when no conversation is open. */
export type ToOutline = {
  type: "state";
  open: boolean;
  /** What a phase not labelled is called: the main conversation labels turns as they finish; a session open read-only does not. */
  unlabelled: string;
  phases: OutlinePhase[];
  snapshot: Snapshot;
  sides: SideInfo[];
  tickets: TicketCard[];
  fetchCost: string;
  ticketUrl: string;
  /** The colours term words take in the editor. */
  termColors: TermColors;
};

/** From the outline page: what its cards send, and scrolling the panel to where a row came up. */
export type FromOutline = FromWebview | { type: "revealEntry"; entryId: string; side?: number };

/** To the ticket graph page. */
export type ToGraph = { type: "graph"; center: string; tickets: TicketCard[]; fetchCost: string; ticketUrl: string };

export type FromGraph =
  | { type: "ready" }
  | { type: "fetch"; key: string }
  | { type: "listChildren"; key: string }
  | { type: "center"; key: string }
  | { type: "openUrl"; url: string }
  | { type: "goToOrigin"; origin: Origin };

export type FromWebview =
  | { type: "ready" }
  | { type: "send"; text: string }
  | { type: "interrupt" }
  /** The model in the top bar was clicked: switch it. */
  | { type: "pickModel" }
  /** Stop one background task from the activity spinner's hover card. */
  | { type: "stopTask"; id: string }
  | { type: "openFile"; path: string; line?: number }
  | { type: "openUrl"; url: string }
  /** The colours and font the page's cards are drawn with, as VS Code gives them to it, so the editor's hover cards match (P85). */
  | { type: "cardLook"; look: CardLook }
  /** Go to definition, or with references Find references, for term T<id> (P84), as F12 and Shift+F12 in a document. */
  | { type: "showTerm"; id: number; references: boolean }
  /** Go to definition, or with references Find references, for an ADR, a document item or a ticket (P40), as F12 and Shift+F12 in a document. */
  | { type: "showRef"; kind: "document" | "ticket"; key: string; references: boolean }
  /** Go to origin on a card (P41): the panel at the message, or the gist when the transcript is gone. */
  | { type: "goToOrigin"; origin: Origin }
  /** Rename… on a settled term's card (P28): asks for the new term, then renames it as F2 does. */
  | { type: "renameTerm"; id: number }
  /** The code names of term T<id> (P93), for its card; the answer is ToWebview "codeNames". */
  | { type: "codeNames"; id: number }
  /** A copy button: the extension writes the clipboard, which a webview may not. */
  | { type: "copy"; text: string }
  | { type: "resolveFiles"; names: string[] }
  /** Files and folders for `@…` typed in the composer. */
  | { type: "completeFiles"; id: number; query: string }
  /** The skills and commands for `/`, sent again when a `/` is typed, so new skills show. */
  | { type: "listCommands" }
  /** Start a side discussion about text selected in an entry of the main one. */
  | { type: "discuss"; entryId: string; quote: string }
  /** Propose a term from a word or short phrase selected in a message (P74). */
  | { type: "proposeTerm"; quote: string }
  | { type: "openSide"; id: number }
  /** A click on [[M7]] or [[S1.M3]] that is not in this panel: the panel that has it shows it. */
  | { type: "openMessage"; key: string }
  /** Fetch a ticket from the tracker now. */
  | { type: "fetchTicket"; key: string }
  /** List an epic's children now. */
  | { type: "listChildren"; key: string }
  /** Open the graph of a ticket's links. */
  | { type: "ticketGraph"; key: string }
  | { type: "bringBack" }
  | { type: "merge" }
  /** Make the session open read-only the main conversation. */
  | { type: "continue" }
  | { type: "editAttachment"; sideId: number; text: string }
  | { type: "dropAttachment"; sideId: number }
  /** A tool call in full, for its row expanded. */
  | { type: "toolCall"; id: string };
