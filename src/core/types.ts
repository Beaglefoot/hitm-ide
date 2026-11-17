// Shapes shared by the extension host and the webview.

export type TermStatus = "open" | "settled" | "dismissed";

export interface TermEntry {
  id: number;
  status: TermStatus;
  idea: string;
  rec: string;
  term: string;
  words: string[];
}

export type DecisionStatus = "open" | "decided";

export interface Decision {
  id: number;
  status: DecisionStatus;
  text: string;
  rec: string;
  answer: string;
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
}

export interface MarkupSettings {
  ticketUrl: string;
  ticketPrefixes: string[];
}

export type EntryKind = "user" | "assistant" | "tool" | "status" | "error" | "command";

/** One item in the conversation as the panel shows it. */
export interface Entry {
  id: string;
  kind: EntryKind;
  text: string;
  /** Tool name, for kind "tool". */
  tool?: string;
  /** What a slash command printed, for kind "command" run by the panel. */
  output?: string;
  /** Message number (M1, M2, ...), for the user's messages. */
  n?: number;
  /** What a user message carried from side discussions. */
  attached?: Attachment[];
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

export type View = { kind: "main" } | { kind: "side"; side: SideInfo };

export type ToWebview =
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
    }
  | { type: "entry"; entry: Entry }
  | { type: "snapshot"; snapshot: Snapshot }
  | { type: "busy"; busy: boolean }
  | { type: "activity"; activity: Activity[] }
  /** A guess at the user's next message, shown in the empty composer. */
  | { type: "suggestion"; text: string }
  | { type: "clear" }
  /** For each name the webview asked about: the path to open, or null when no such file. */
  | { type: "files"; found: Record<string, string | null> }
  | { type: "sides"; sides: SideInfo[]; view: View }
  | { type: "attachments"; attachments: Attachment[] }
  | { type: "costs"; costs: Costs }
  /** Bring back is writing its summary. */
  | { type: "working"; label: string | null };

export type FromWebview =
  | { type: "ready" }
  | { type: "send"; text: string }
  | { type: "interrupt" }
  /** Stop one background task from the activity spinner's hover card. */
  | { type: "stopTask"; id: string }
  | { type: "openFile"; path: string; line?: number }
  | { type: "openUrl"; url: string }
  | { type: "resolveFiles"; names: string[] }
  /** Start a side discussion about text selected in an entry of the main one. */
  | { type: "discuss"; entryId: string; quote: string }
  | { type: "openSide"; id: number }
  | { type: "bringBack" }
  | { type: "merge" }
  | { type: "editAttachment"; sideId: number; text: string }
  | { type: "dropAttachment"; sideId: number };
