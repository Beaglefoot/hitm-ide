// Completion in the composer: `@` for files, folders and references, `/` for skills
// and commands. Pure, so the page and the extension share it and tests can run it.

import type { Decision, DocItem, SideInfo, TermEntry } from "./types.ts";

export type CompletionKind = "file" | "folder" | "command" | "decision" | "term" | "ticket" | "message" | "side" | "document";

export interface Completion {
  kind: CompletionKind;
  /** What the row shows: the path, `/name`, or the key. */
  label: string;
  /** Grey text after the label: an argument hint, a question, a title. */
  detail: string;
  /** What replaces the typed `@…` or `/…`. */
  insert: string;
  /** Higher matches better. */
  score: number;
  /** The row's badge, when the kind's own name says too little: a document reference's file. */
  badge?: string;
}

/** A skill or command Claude Code offers, as `Query.supportedCommands()` gives it. */
export interface CommandInfo {
  name: string;
  description: string;
  argumentHint: string;
}

/** The `@…` or `/…` being typed at the caret, from its trigger character up to the caret. */
export interface Trigger {
  char: "@" | "/";
  start: number;
  query: string;
}

/**
 * What the caret is completing, if anything. `/` only as the message's first word,
 * where Claude Code reads a command; `@` at the start or after a space.
 */
export function triggerAt(text: string, caret: number): Trigger | undefined {
  const before = text.slice(0, caret);
  const slash = /^(\s*)\/(\S*)$/.exec(before);
  if (slash) return { char: "/", start: slash[1].length, query: slash[2] };
  const at = /(^|\s)@([^\s@]*)$/.exec(before);
  if (at) return { char: "@", start: before.length - at[2].length - 1, query: at[2] };
  return undefined;
}

/**
 * Puts a chosen completion in place of the typed `@…` or `/…`, and of the rest of
 * the word after the caret. A space follows, except after a folder, whose files
 * come next.
 */
export function applyCompletion(text: string, caret: number, trigger: Trigger, insert: string): { text: string; caret: number } {
  const rest = /^\S*/.exec(text.slice(caret))![0].length;
  const after = text.slice(caret + rest);
  const space = insert.endsWith("/") || /^\s/.test(after) ? "" : " ";
  const added = insert + space;
  return { text: text.slice(0, trigger.start) + added + after, caret: trigger.start + added.length };
}

/**
 * How well a name matches what was typed, or undefined when it does not. A match
 * at the start beats one at a word's start (after `/`, `-`, `_`, `.` or a space),
 * which beats one inside a word; with fuzzy, the typed letters in order with gaps
 * match last. Shorter names win ties.
 */
export function score(name: string, query: string, fuzzy = true): number | undefined {
  if (!query) return 0;
  const n = name.toLowerCase();
  const q = query.toLowerCase();
  const short = Math.max(0, 200 - n.length) / 1000;
  if (n.startsWith(q)) return 4 + short;
  const at = n.indexOf(q);
  if (at > 0) return (/[/\-_.\s]/.test(n[at - 1]) ? 3 : 2) + short;
  if (!fuzzy) return undefined;
  let i = 0;
  let gaps = 0;
  for (let j = 0; j < n.length && i < q.length; j++) {
    if (n[j] === q[i]) i++;
    else if (i > 0) gaps++;
  }
  return i === q.length ? 1 - Math.min(gaps, 99) / 100 + short / 10 : undefined;
}

/**
 * A file's best score: against its name, so `pan` finds `src/panel.ts`, or its whole
 * path. Letters with gaps match only within the name: across a path they find
 * nearly anything.
 */
function pathScore(path: string, query: string): number | undefined {
  const name = path.replace(/\/$/, "").split("/").pop() ?? path;
  const a = score(name, query);
  const b = score(path, query, false);
  if (a === undefined) return b;
  // The name counts for more, but a deep path is a little worse than a shallow one.
  return Math.max(a + 0.5 - path.split("/").length / 100, b ?? 0);
}

/** `@path`, quoted when the path has a space, as Claude Code reads it. */
export function mention(path: string): string {
  return /\s/.test(path) ? `@"${path}"` : `@${path}`;
}

/** Each folder that holds one of the files, with a trailing slash. */
function folders(files: string[]): string[] {
  const out = new Set<string>();
  for (const f of files) {
    for (let at = f.lastIndexOf("/"); at > 0; at = f.lastIndexOf("/", at - 1)) {
      const d = f.slice(0, at + 1);
      if (out.has(d)) break;
      out.add(d);
    }
  }
  return Array.from(out);
}

const byScore = (a: Completion, b: Completion) => b.score - a.score;

/**
 * The project's files and folders that match, best first. A query that ends in `/`
 * lists what is in that folder; an empty one, the top level.
 */
export function fileCompletions(files: string[], query: string, limit = 50): Completion[] {
  const all = [...folders(files).map((p) => ({ p, kind: "folder" as const })), ...files.map((p) => ({ p, kind: "file" as const }))];
  const out: Completion[] = [];
  const inFolder = !query || query.endsWith("/");
  for (const { p, kind } of all) {
    let s: number | undefined;
    if (inFolder) {
      // Directly inside the folder typed (the top level for none), folders first.
      const rest = p.startsWith(query) ? p.slice(query.length).replace(/\/$/, "") : undefined;
      if (rest === undefined || !rest || rest.includes("/")) continue;
      s = kind === "folder" ? 0.5 : 0;
    } else s = pathScore(p, query);
    if (s !== undefined) out.push({ kind, label: p, detail: "", insert: mention(p), score: s });
  }
  // A folder's contents read in name order, folders first.
  return out.sort((a, b) => byScore(a, b) || (inFolder ? a.label.localeCompare(b.label) : 0)).slice(0, limit);
}

/** What the page knows that `@` can refer to. */
export interface RefSource {
  decisions: Decision[];
  terms: TermEntry[];
  /** The messages that can be cited, oldest first, this panel's own last: M7, S1.M3. */
  messages: Array<{ key: string; text: string }>;
  sides: SideInfo[];
  /** label: how the key is written, #12 for an issue in the origin repository. */
  tickets: Array<{ key: string; label?: string; title?: string }>;
  /** Items the project's Markdown files define: numbered items and headings. */
  documents?: DocItem[];
}

/** A line of text cut to fit a row. */
const line = (text: string, max = 80) => {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
};

/** With nothing typed after `@`, these come before the files: open items and the latest messages. */
const FIRST = 1;
const LAST = -1;
const RECENT_MESSAGES = 5;

/**
 * Decisions, terms, tickets, messages and side discussions that match, best first.
 * The key (D3, PLT-12) or a term's name matches as a file does; the rest of the text
 * only where the typed letters appear together, and counts for less. An empty query
 * lists open decisions and terms and the latest messages ahead of the files, and
 * the rest after them.
 */
export function refCompletions(src: RefSource, query: string, limit = 50): Completion[] {
  const out: Completion[] = [];
  const add = (kind: CompletionKind, label: string, detail: string, insert: string, names: string[], text: string, empty: number) => {
    const named = names.map((n) => score(n, query)).filter((s) => s !== undefined) as number[];
    const inText = score(text, query, false);
    const best = Math.max(...named, inText === undefined ? -Infinity : inText - 2);
    if (best === -Infinity) return;
    out.push({ kind, label, detail: line(detail), insert, score: query ? best : empty });
  };
  for (const d of src.decisions) {
    add("decision", `D${d.id}`, d.text, `[[D${d.id}]]`, [`D${d.id}`], d.text, d.status === "open" ? FIRST + 0.3 : LAST);
  }
  for (const t of src.terms) {
    if (t.status === "dismissed") continue;
    const name = t.status === "settled" ? t.term : t.rec;
    // A settled term reads as itself; an open one is cited by number until it has a name.
    const insert = t.status === "settled" ? `[[${t.term}]]` : `[[T${t.id}]]`;
    add("term", name, `T${t.id}: ${t.idea}`, insert, [`T${t.id}`, name, ...t.words], t.idea, t.status === "open" ? FIRST + 0.2 : LAST);
  }
  for (const k of src.tickets) {
    const written = k.label ?? k.key;
    add("ticket", written, k.title ?? "", written, [...new Set([written, k.key])], k.title ?? "", LAST);
  }
  src.messages.forEach((m, i) => {
    const age = src.messages.length - i;
    add("message", m.key, m.text, `[[${m.key}]]`, [m.key], m.text, age <= RECENT_MESSAGES ? FIRST + 0.1 - age / 100 : LAST);
  });
  for (const s of src.sides) add("side", `S${s.id}`, s.quote, `[[S${s.id}]]`, [`S${s.id}`], s.quote, LAST);
  // An item reads as its key (P13); a heading by its text, cited by file and anchor;
  // a decision by its title, cited by id. The badge names the file, since the kind
  // alone says little.
  for (const d of src.documents ?? []) {
    const before = out.length;
    if (d.decision) add("document", d.text, `ADR ${d.decision.id}`, `[[${d.key}]]`, [d.text, `ADR ${d.decision.id}`, d.decision.id], d.context ?? "", LAST);
    else if (d.key.includes("#")) add("document", d.text, d.context ?? "", `[[${d.key}]]`, [d.text], d.context ?? "", LAST);
    else add("document", d.key, d.text, d.key, [d.key], d.text, LAST);
    if (out.length > before) out[out.length - 1].badge = d.file;
  }
  return out.sort(byScore).slice(0, limit);
}

/** Skills and commands whose name matches, best first; an empty query lists them all by name. */
export function commandCompletions(commands: CommandInfo[], query: string): Completion[] {
  const out: Completion[] = [];
  for (const c of commands) {
    const s = score(c.name, query);
    if (s === undefined) continue;
    const detail = [c.argumentHint, line(c.description, 120)].filter(Boolean).join("  ");
    out.push({ kind: "command", label: `/${c.name}`, detail, insert: `/${c.name}`, score: s });
  }
  return query ? out.sort(byScore) : out.sort((a, b) => a.label.localeCompare(b.label));
}

const NEW_CONVERSATION = "Starts a new conversation; this one stays in Open session.";

/** The panel's own commands, which run without Claude: listed even when their skills are not installed. */
const PANEL_COMMANDS: CommandInfo[] = [
  { name: "dec", description: "This session's decision ledger. Runs in the panel.", argumentHint: "[N [answer] | add text -r rec | sync | reopen N]" },
  { name: "terms", description: "The project's term list. Runs in the panel.", argumentHint: "[N [term] | scan PATH... | sync]" },
  { name: "clear", description: NEW_CONVERSATION, argumentHint: "" },
];

/** Claude Code's commands the panel runs itself, described as the panel does them, in place of Claude Code's text. */
const PANEL_RUNS: Record<string, string> = {
  clear: NEW_CONVERSATION,
  reset: NEW_CONVERSATION,
  new: NEW_CONVERSATION,
  resume: "Opens a session of this project, from the session picker.",
};

/**
 * The list `/` completes: Claude Code's, with the panel's `/dec`, `/terms` and
 * `/clear` added when missing, the panel's text for the commands it runs itself,
 * and without internal commands (names starting with `_`) or repeated names.
 */
export function commandList(fromClaude: CommandInfo[]): CommandInfo[] {
  const seen = new Set<string>();
  const out: CommandInfo[] = [];
  for (const c of [...fromClaude, ...PANEL_COMMANDS]) {
    if (c.name.startsWith("_") || seen.has(c.name)) continue;
    seen.add(c.name);
    const own = PANEL_RUNS[c.name];
    out.push({ name: c.name, description: own ?? c.description ?? "", argumentHint: own ? "" : (c.argumentHint ?? "") });
  }
  return out;
}

/** References and files in one list, best first; a reference first where they tie. */
export function mergeCompletions(refs: Completion[], files: Completion[], limit = 50): Completion[] {
  return [...refs, ...files].sort(byScore).slice(0, limit);
}

/** The modifier keys and key of a keydown, as far as the completion list reads them. */
export interface KeyLike {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

/**
 * Which way a key moves in the completion list: Down or Ctrl+N to the next row, Up or
 * Ctrl+P to the one before, as in Emacs, shells and the editor's own suggestions.
 * Ctrl on every platform, so Cmd+N and Cmd+P keep their meaning on macOS.
 */
export function listStep(e: KeyLike): 1 | -1 | undefined {
  if (e.altKey || e.metaKey || e.shiftKey) return undefined;
  if (!e.ctrlKey) return e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : undefined;
  const key = e.key.toLowerCase();
  return key === "n" ? 1 : key === "p" ? -1 : undefined;
}
