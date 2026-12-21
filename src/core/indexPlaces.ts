// Find references from the `places` index (P40): where a term's words, an ADR, a
// ticket or a document item are cited, in files and in conversations, as the index's
// providers recorded them. A place in a conversation is shown in a read-only text
// view of its transcript, which `places view` writes, so its line and column land
// on the text the index read. Free of VS Code: the terms server reads the places,
// and VS Code's client shows the views.

import type { DocumentIndex } from "./documents.ts";
import { isIssueKey } from "./issues.ts";
import type { Citation } from "./tickets.ts";

/** What the index keeps, as far as references read it. */
export interface PlacesIndex {
  providers?: Record<string, unknown>;
  files?: Record<string, { places?: Record<string, { hits?: unknown[] }> }>;
  transcripts?: { folder?: string };
  sessions?: Record<string, { time?: string; side?: number; places?: Record<string, unknown[]> }>;
}

export function readPlacesIndex(text: string | undefined): PlacesIndex | undefined {
  if (!text) return undefined;
  try {
    const data = JSON.parse(text) as PlacesIndex | null;
    return data && typeof data === "object" ? data : undefined;
  } catch {
    return undefined;
  }
}

/** A place in a file: its path in the project, its line from 0, its column in characters, as Python counts them. */
export interface FilePlace {
  path: string;
  line: number;
  column: number;
  matched: string;
  key: string;
}

/** A place in a conversation: the session, the message's id, and the place's line (from 1) and column in the message. */
export interface TalkPlace {
  session: string;
  message: string;
  line: number;
  column: number;
  matched: string;
  key: string;
}

const isString = (v: unknown): v is string => typeof v === "string";

/** Every place PROVIDER recorded in the files whose key WANTED takes, by path. */
export function filePlaces(index: PlacesIndex | undefined, provider: string, wanted: (key: string) => boolean): FilePlace[] {
  const out: FilePlace[] = [];
  for (const [path, file] of Object.entries(index?.files ?? {})) {
    for (const h of file?.places?.[provider]?.hits ?? []) {
      if (!Array.isArray(h) || typeof h[0] !== "number" || typeof h[1] !== "number" || !isString(h[2]) || !isString(h[3])) continue;
      if (wanted(h[3])) out.push({ path, line: h[0] - 1, column: h[1], matched: h[2], key: h[3] });
    }
  }
  return out.sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line || a.column - b.column);
}

/**
 * Every place PROVIDER recorded in conversations whose key WANTED takes: sessions
 * oldest first, each place in the order it was said, as `places where` lists them.
 */
export function talkPlaces(index: PlacesIndex | undefined, provider: string, wanted: (key: string) => boolean): TalkPlace[] {
  const sessions = index?.sessions ?? {};
  const order = Object.keys(sessions).sort((a, b) => (sessions[a]?.time ?? "").localeCompare(sessions[b]?.time ?? "") || a.localeCompare(b));
  const out: TalkPlace[] = [];
  for (const session of order) {
    for (const h of sessions[session]?.places?.[provider] ?? []) {
      // [message id, number, who, offset, line, column, text matched, key, flags…]
      if (!Array.isArray(h) || !isString(h[0]) || typeof h[4] !== "number" || typeof h[5] !== "number" || !isString(h[6]) || !isString(h[7])) continue;
      if (wanted(h[7])) out.push({ session, message: h[0], line: h[4], column: h[5], matched: h[6], key: h[7] });
    }
  }
  return out;
}

/** Whether the index has SESSION's transcript, which it reads only while Claude Code keeps it. */
export const hasSession = (index: PlacesIndex | undefined, session: string): boolean => !!index?.sessions?.[session];

/** Whether PATH is Markdown, as the index reads it whole; anything else it read is code. */
export const isMarkdownPath = (path: string): boolean => /\.(?:md|markdown)$/i.test(path);

/** A column counted in characters, as Python counts them, in UTF-16 units, as an editor counts them. */
export function utf16Column(line: string, column: number): number {
  let units = 0;
  let chars = 0;
  for (const c of line) {
    if (chars++ >= column) break;
    units += c.length;
  }
  return units;
}

/**
 * The key the panel knows an index key by: the references provider records a form
 * as written, and the reader judges it against the project's items. A heading's
 * file is resolved as the panel resolves it (`DESIGN#outline` is
 * `DESIGN.md#outline`); an item, an ADR, a ticket and an issue keep their key.
 */
export function panelKey(docs: DocumentIndex, key: string): string | undefined {
  if (isIssueKey(key)) return key;
  const hash = key.indexOf("#");
  if (hash > 0) return docs.headingKey(key.slice(0, hash), key.slice(hash + 1));
  return key;
}

/** Whether an index key names KEY, as the panel knows it; each key is resolved once. */
export function namesKey(docs: DocumentIndex, key: string): (indexKey: string) => boolean {
  const seen = new Map<string, boolean>();
  return (k) => {
    let yes = seen.get(k);
    if (yes === undefined) seen.set(k, (yes = k === key || panelKey(docs, k) === key));
    return yes;
  };
}

// --- the view of a transcript ---------------------------------------------------

/** The scheme of a transcript's read-only view (ADR 20261221-084952), which VS Code's client serves. */
export const TRANSCRIPT_SCHEME = "hitm-transcript";

/** A transcript as `places view` writes it: its text, and each message's id and the line its text starts on, from 0. */
export interface TranscriptView {
  text: string;
  messages: Array<[string, number]>;
}

/** Which view a URI shows: the session of the project at ROOT, or, with CITED, what a ticket's record quotes of it. */
export interface ViewAddress {
  root: string;
  session: string;
  cited?: string;
}

/**
 * The URI of a session's view: under Conversations, named by the session's first 8
 * characters, as `terms where` names it, so the references list groups places by it.
 * The address is one base64url token, which no URI encoding changes.
 */
export function viewUri(a: ViewAddress): string {
  const token = Buffer.from(JSON.stringify([a.root, a.session, a.cited ?? ""]), "utf8").toString("base64url");
  return `${TRANSCRIPT_SCHEME}:/Conversations/${a.session.slice(0, 8)}.md?${token}`;
}

export function parseViewUri(uri: string): ViewAddress | undefined {
  if (!uri.startsWith(`${TRANSCRIPT_SCHEME}:`)) return undefined;
  const q = uri.indexOf("?");
  try {
    const [root, session, cited] = JSON.parse(Buffer.from(uri.slice(q + 1).split("#")[0], "base64url").toString("utf8")) as unknown[];
    if (q < 0 || typeof root !== "string" || typeof session !== "string" || !root || !session) return undefined;
    return { root, session, ...(typeof cited === "string" && cited ? { cited } : {}) };
  } catch {
    return undefined;
  }
}

/** Where a place in a conversation is in its view: line from 0, and its start and end in UTF-16 units; undefined when its message is not there. */
export function viewPlace(view: TranscriptView, lines: string[], p: Pick<TalkPlace, "message" | "line" | "column" | "matched">): { line: number; start: number; end: number } | undefined {
  const at = view.messages.find(([id]) => id === p.message)?.[1];
  if (at === undefined) return undefined;
  const line = at + p.line - 1;
  const start = utf16Column(lines[line] ?? "", p.column);
  return { line, start, end: start + p.matched.length };
}

/** The message a line of the view is in: the last one starting at or above it. */
export function messageAt(view: TranscriptView, line: number): string | undefined {
  let found: string | undefined;
  for (const [id, at] of view.messages) {
    // A message's heading is two lines above its text.
    if (at - 2 > line) break;
    found = id;
  }
  return found;
}

/**
 * The view of a session whose transcript is gone, from what a ticket's record quotes
 * of it (P40): a block per citation, headed as the panel numbers the message, holding
 * the quote. A place in it is the quote's first line.
 */
export function citedView(session: string, key: string, cited: Citation[]): TranscriptView {
  const out = [`# Session ${session.slice(0, 8)}`, "", `Claude Code no longer keeps this transcript: what the record of ${key} quotes of it.`, ""];
  const messages: Array<[string, number]> = [];
  for (const c of cited.filter((x) => x.session === session)) {
    const label = c.side ? (c.n ? `S${c.side}.M${c.n}` : `S${c.side}`) : c.n ? `M${c.n}` : "";
    out.push(`## ${label ? `${label} ` : ""}(quoted)`, "");
    messages.push([c.entry, out.length]);
    out.push(...c.quote.split("\n"), "");
  }
  return { text: out.join("\n"), messages };
}

/** The citations of a ticket's record whose session the index no longer has. */
export function goneCitations(index: PlacesIndex | undefined, cited: Citation[]): Citation[] {
  return cited.filter((c) => !hasSession(index, c.session));
}

/** Where a gone citation is in its view: the start of the quote's first line, across the key where the quote has it. */
export function citedPlace(view: TranscriptView, lines: string[], c: Citation, key: string): { line: number; start: number; end: number } | undefined {
  const at = view.messages.find(([id]) => id === c.entry)?.[1];
  if (at === undefined) return undefined;
  const text = lines[at] ?? "";
  const start = Math.max(0, text.indexOf(key));
  return { line: at, start, end: text.includes(key) ? start + key.length : start };
}

/** "3 places in code", for an ADR file's lens (ADR 20261221-084953). */
export function codeLensTitle(n: number): string {
  return `${n} ${n === 1 ? "place" : "places"} in code`;
}
