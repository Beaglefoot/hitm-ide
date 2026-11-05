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

export type EntryKind = "user" | "assistant" | "tool" | "status" | "error";

/** One item in the conversation as the panel shows it. */
export interface Entry {
  id: string;
  kind: EntryKind;
  text: string;
  /** Tool name, for kind "tool". */
  tool?: string;
  /** Message number (M1, M2, ...), for kinds "user" and "assistant". */
  n?: number;
}

export type ToWebview =
  | { type: "init"; entries: Entry[]; snapshot: Snapshot; settings: MarkupSettings; busy: boolean }
  | { type: "entry"; entry: Entry }
  | { type: "snapshot"; snapshot: Snapshot }
  | { type: "busy"; busy: boolean }
  | { type: "clear" }
  /** For each name the webview asked about: the path to open, or null when no such file. */
  | { type: "files"; found: Record<string, string | null> };

export type FromWebview =
  | { type: "ready" }
  | { type: "send"; text: string }
  | { type: "interrupt" }
  | { type: "openFile"; path: string; line?: number }
  | { type: "openUrl"; url: string }
  | { type: "resolveFiles"; names: string[] };
