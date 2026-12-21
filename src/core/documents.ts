// Document references: items the project's Markdown files define, found without
// any setting. Every heading of every Markdown file is one (DESIGN.md#outline).
// Numbered list items are too (`- [ ] P13: …` in PLAN.md), once a file has a few
// with the same prefix, so a stray `- Q1: …` does not start a kind. This reads a
// file's text into its items, and resolves what a reference names against them.
// A file in docs/decisions/ is one lasting decision (P32), read whole into one
// item keyed adr:<id>, cited as [[adr:20261106-163402]] or ADR 20261106-163402.
// Free of Node and VS Code, so the webview uses it too.

import type { DecisionRecord, DocItem, Origin } from "./types.ts";

/** Prefixes the panel's own references use: decisions, terms, messages, side discussions. */
const BUILT_IN = new Set(["D", "T", "M", "S"]);
/** How many items with one prefix a file needs before the prefix counts as defined there. */
export const MIN_ITEMS = 3;
/** A heading's opening paragraph on its card, cut to this length. */
const CONTEXT_LENGTH = 240;

/** Markdown links read as their text: `[panel](DESIGN.md#panel)` is "panel". */
const unlink = (text: string) => text.replace(/\[([^\]\n]*)\]\([^)\n]*\)/g, "$1");

/**
 * A heading's anchor as GitHub makes it: lower case, punctuation dropped, spaces
 * as hyphens. "References in text" is references-in-text.
 */
export function slug(heading: string): string {
  return unlink(heading)
    .replace(/`/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

const HEADING = /^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
/** `- [ ] P13: text`, `* P13 — text`, `1. ADR4: text`. */
const ITEM = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[([ xX])\]\s+)?([A-Z]{1,6})(\d{1,5})\s*[:.–—-]\s+(.*)$/;
/** `(needs: P26, P39)` at the end of an item: the items it cannot start without. */
const NEEDS = /\s*\(needs:\s*([A-Z]{1,6}\d{1,5}(?:\s*,\s*[A-Z]{1,6}\d{1,5})*)\s*\)\s*$/;

/** An item's text without its needs, and the keys it needs (P026 as P26). */
export function splitNeeds(text: string): { text: string; needs?: string[] } {
  const m = NEEDS.exec(text);
  if (!m) return { text };
  const needs = m[1].split(",").map((k) => k.trim().replace(/\d+$/, (n) => String(Number(n))));
  return { text: text.slice(0, m.index).trim(), needs };
}

/** The document's lines with those inside code fences blanked, so a `#` there is not a heading. */
export function outsideFences(text: string): string[] {
  let fence = "";
  return text.split(/\r?\n/).map((line) => {
    const open = FENCE.exec(line);
    if (fence) {
      if (open && open[1][0] === fence[0] && open[1].length >= fence.length) fence = "";
      return "";
    }
    if (open) {
      fence = open[1];
      return "";
    }
    return line;
  });
}

/** The first paragraph under a heading, as one line: what the section is about. */
function firstParagraph(lines: string[], from: number): string {
  const out: string[] = [];
  for (let i = from; i < lines.length; i++) {
    const line = lines[i];
    if (HEADING.test(line)) break;
    if (!line.trim()) {
      if (out.length) break;
      continue;
    }
    // A table, a list or a quote is not the section's opening sentence.
    if (!out.length && /^\s*(?:[|>]|[-*+]\s|\d+[.)]\s)/.test(line)) break;
    out.push(line.trim());
  }
  const text = unlink(out.join(" "));
  return text.length > CONTEXT_LENGTH ? `${text.slice(0, CONTEXT_LENGTH - 1)}…` : text;
}

/**
 * The items one Markdown file defines: its headings, and its numbered list items
 * for each prefix it uses at least MIN_ITEMS times. `file` is the path relative to
 * the project, `path` the full one. A key defined twice in a file keeps its first line.
 */
export function parseMarkdown(file: string, path: string, text: string): DocItem[] {
  const lines = outsideFences(text);
  const headings: DocItem[] = [];
  const items: DocItem[] = [];
  const counts = new Map<string, number>();
  const seen = new Set<string>();
  // GitHub numbers a repeated anchor: outline, outline-1, outline-2.
  const used = new Map<string, number>();
  let section: string | undefined;
  lines.forEach((line, i) => {
    const heading = HEADING.exec(line);
    if (heading) {
      section = unlink(heading[2]).trim();
      const stem = slug(heading[2]);
      const n = used.get(stem) ?? 0;
      used.set(stem, n + 1);
      const context = firstParagraph(lines, i + 1);
      headings.push({ key: `${file}#${n ? `${stem}-${n}` : stem}`, file, path, line: i + 1, text: section, ...(context ? { context } : {}) });
      return;
    }
    const m = ITEM.exec(line);
    if (!m || BUILT_IN.has(m[2])) return;
    const key = `${m[2]}${Number(m[3])}`;
    counts.set(m[2], (counts.get(m[2]) ?? 0) + 1);
    if (seen.has(key)) return;
    seen.add(key);
    const { text, needs } = splitNeeds(m[4].trim());
    items.push({
      key,
      file,
      path,
      line: i + 1,
      text,
      ...(m[1] ? { done: m[1] !== " " } : {}),
      ...(needs ? { needs } : {}),
      ...(section ? { context: section } : {}),
    });
  });
  const decision = parseDecision(file, path, text);
  return [...(decision ? [decision] : []), ...headings, ...items.filter((item) => (counts.get(prefixOf(item.key)) ?? 0) >= MIN_ITEMS)];
}

/** The folder of a project's lasting decisions, one file each (DESIGN.md#decisions). */
export const DECISIONS_DIR = "docs/decisions/";
/** The index `dec index` writes there: a list of the files, not a decision. */
const DECISIONS_INDEX = `${DECISIONS_DIR}INDEX.md`;
/** A decision's id, the creation time in UTC: 20261106-163402. */
const DECISION_ID = /^(\d{8}-\d{6})(?!\d)/;
const REPLACED = /^(?:replaced|superseded)\b/i;

/** The key a decision is cited by: adr:20261106-163402. */
export const decisionKey = (id: string) => `adr:${id}`;
export const isDecisionKey = (key: string) => key.startsWith("adr:");

/** A front matter value: a quoted one unquoted, a `#` in it kept; else the text before a comment. */
function scalar(raw: string): string {
  const value = raw.trim();
  const double = /^"((?:[^"\\]|\\.)*)"/.exec(value);
  if (double) {
    try {
      return JSON.parse(`"${double[1]}"`) as string;
    } catch {
      return double[1];
    }
  }
  const single = /^'((?:[^']|'')*)'/.exec(value);
  if (single) return single[1].replace(/''/g, "'");
  return value.replace(/(^|\s+)#.*$/, "").trim();
}

/**
 * The origin an ADR's front matter names: `origin: session <id> message <id>` with a
 * `gist:` line, as `dec promote` writes it; an older file's `session f4dc8cb2 #12`
 * names only its session and the decision's number in its ledger (P41). OF names
 * the ADR for the note where Go to origin lands.
 */
function decisionOrigin(meta: Map<string, string>, lines: string[], of: string): Origin | undefined {
  const m = /^session\s+([\w.-]+)(?:\s+message\s+([\w.-]+))?/.exec(meta.get("origin") ?? "");
  if (!m) return undefined;
  const gist = meta.get("gist");
  // An old ADR's `#N`, which the front matter reads as a comment: the decision's number in that session's ledger.
  const n = m[2] ? undefined : lines.map((line) => /^origin:\s*session\s+\S+\s+#(\d+)\s*$/.exec(line)?.[1]).find(Boolean);
  return { session: m[1], ...(m[2] ? { message: m[2] } : {}), ...(gist ? { gist } : {}), of, ...(n ? { number: Number(n) } : {}) };
}

/**
 * ADR 20261221-101910: each `## Amended <date>` section names the message it was
 * settled in on an `origin:` line under its heading, as `dec promote --amends`
 * writes it: `session <id> message <id>`, or `session <id> #N` from a ledger row
 * with no message recorded.
 */
function amendmentOrigins(lines: string[], of: string): Origin[] {
  const out: Origin[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/^ {0,3}##\s+Amended\b/.test(lines[i])) continue;
    let j = i + 1;
    while (j < lines.length && !lines[j].trim()) j++;
    const m = /^origin:\s*session\s+([\w.-]+)(?:\s+message\s+([\w.-]+)|\s+#(\d+))?\s*$/.exec(lines[j] ?? "");
    if (m) out.push({ session: m[1], ...(m[2] ? { message: m[2] } : {}), of, ...(m[3] ? { number: Number(m[3]) } : {}) });
  }
  return out;
}

/**
 * A file's front matter: the `key: value` lines between its opening `---` lines,
 * comments and quotes dropped, and how many lines the block takes. None when the
 * block is not closed.
 */
function frontMatter(lines: string[]): { meta: Map<string, string>; end: number } {
  const meta = new Map<string, string>();
  if (lines[0]?.trim() !== "---") return { meta, end: 0 };
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") return { meta, end: i + 1 };
    const m = /^\s*([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    meta.set(m[1].toLowerCase(), scalar(m[2]));
  }
  return { meta: new Map(), end: 0 };
}

/**
 * A decision file read whole (DESIGN.md#decisions): its id, from the front matter
 * or the start of its name; its title, the first top-level heading; its opening
 * paragraph; and what its front matter says. Undefined for a file outside
 * docs/decisions/, the index, or a file with no id.
 */
export function parseDecision(file: string, path: string, text: string): DocItem | undefined {
  if (!file.startsWith(DECISIONS_DIR) || file === DECISIONS_INDEX) return undefined;
  const name = file.slice(DECISIONS_DIR.length);
  if (name.includes("/")) return undefined;
  const raw = text.split(/\r?\n/);
  const { meta, end } = frontMatter(raw);
  const named = DECISION_ID.exec(name);
  const fromMeta = DECISION_ID.exec(meta.get("id") ?? "");
  const id = (fromMeta && fromMeta[0] === meta.get("id") ? fromMeta[1] : undefined) ?? named?.[1];
  if (!id) return undefined;
  const lines = outsideFences(raw.map((line, i) => (i < end ? "" : line)).join("\n"));
  const at = lines.findIndex((line) => /^ {0,3}#\s/.test(line));
  const title = at >= 0 ? unlink(HEADING.exec(lines[at])![2]).trim() : "";
  const stem = (named ? name.slice(named[0].length) : name).replace(/\.(?:md|markdown)$/i, "").replace(/^[-_ ]+/, "").replace(/-/g, " ");
  const status = meta.get("status") || "active";
  const replaced = REPLACED.test(status);
  const by = replaced ? /\d{8}-\d{6}/.exec(status)?.[0] : undefined;
  const decision: DecisionRecord = {
    id,
    status,
    replaced,
    ...(by ? { replacedBy: by } : {}),
    ...(meta.get("date") ? { date: meta.get("date") } : {}),
    ...(meta.get("topic") ? { topic: meta.get("topic") } : {}),
  };
  const origin = decisionOrigin(meta, raw.slice(0, end), `ADR ${id}: ${title || stem || id}`);
  if (origin) decision.origin = origin;
  const amendments = amendmentOrigins(lines, `ADR ${id}: ${title || stem || id}`);
  if (amendments.length) decision.amendments = amendments;
  const context = firstParagraph(lines, at >= 0 ? at + 1 : end);
  return {
    key: decisionKey(id),
    file,
    path,
    line: at >= 0 ? at + 1 : 1,
    text: title || stem || id,
    ...(context ? { context } : {}),
    decision,
  };
}

/**
 * What docs/decisions/INDEX.md is made of: each decision's id, file, title, topic
 * and status, from every file that has one, so the index is written again only
 * when one of those changes. Empty when there are none.
 */
export function decisionsSignature(files: DocItem[][]): string {
  const rows = files.flat().filter((i) => i.decision).map((i) => [i.key, i.file, i.text, i.decision!.topic ?? "", i.decision!.status]);
  return rows.length ? JSON.stringify(rows.sort((a, b) => (a.join("\0") < b.join("\0") ? -1 : 1))) : "";
}

/** P for P13; empty for a heading's key. */
export const prefixOf = (key: string) => /^([A-Z]+)\d+$/.exec(key)?.[1] ?? "";

/**
 * Every file's items as one list. An item key defined in two files keeps the
 * first file's, in the order given, and names the others in `also`.
 */
export function mergeItems(files: DocItem[][]): DocItem[] {
  const out: DocItem[] = [];
  const first = new Map<string, DocItem>();
  for (const items of files) {
    for (const item of items) {
      const earlier = first.get(item.key);
      if (earlier) {
        if (earlier.file !== item.file) earlier.also = [...(earlier.also ?? []), { file: item.file, path: item.path, line: item.line }];
        continue;
      }
      const copy = { ...item };
      first.set(item.key, copy);
      out.push(copy);
    }
  }
  return out;
}

/** Each item prefix and the files that define it, for the prompt and for a missing item's card. */
export function itemPrefixes(items: DocItem[]): Array<{ prefix: string; files: string[] }> {
  const files = new Map<string, Set<string>>();
  for (const item of items) {
    const prefix = prefixOf(item.key);
    if (!prefix) continue;
    if (!files.has(prefix)) files.set(prefix, new Set());
    files.get(prefix)!.add(item.file);
  }
  return [...files].map(([prefix, set]) => ({ prefix, files: [...set] }));
}

const MARKDOWN = /\.(?:md|markdown)$/i;
const baseName = (file: string) => file.slice(file.lastIndexOf("/") + 1);

/** What a reference can name, looked up fast: one per list of items. */
export class DocumentIndex {
  readonly items: DocItem[];
  /** Item prefixes, longest first, so ADR is tried before A. */
  readonly prefixes: string[];
  private readonly byKey: Map<string, DocItem>;
  /** The project's Markdown files with headings, relative to the project. */
  private readonly files: Set<string>;

  constructor(items: DocItem[] = []) {
    this.items = items;
    this.byKey = new Map(items.map((i) => [i.key, i]));
    this.files = new Set(items.filter((i) => i.key.includes("#")).map((i) => i.file));
    this.prefixes = [...new Set(items.map((i) => prefixOf(i.key)).filter(Boolean))].sort((a, b) => b.length - a.length);
  }

  get(key: string): DocItem | undefined {
    return this.byKey.get(key);
  }

  /**
   * The Markdown file a name means: its path (`docs/api.md`, `./DESIGN.md`), or its
   * name alone, with or without `.md`, when only one file has it.
   */
  file(name: string): string | undefined {
    const plain = name.replace(/^\.\//, "").replace(/\/+/g, "/");
    const tries = MARKDOWN.test(plain) ? [plain] : [`${plain}.md`, `${plain}.markdown`];
    for (const t of tries) if (this.files.has(t)) return t;
    const wanted = new Set(tries.map((t) => baseName(t).toLowerCase()));
    const matches = [...this.files].filter((f) => wanted.has(baseName(f).toLowerCase()));
    return matches.length === 1 ? matches[0] : undefined;
  }

  /** P13 for [[P13]] or [[p013]], when P is a prefix some file defines. */
  itemKey(text: string): string | undefined {
    const m = /^([A-Za-z]+)(\d+)$/.exec(text);
    const prefix = m && this.prefixes.find((p) => p === m[1].toUpperCase());
    return prefix ? `${prefix}${Number(m![2])}` : undefined;
  }

  /** adr:20261106-163402 for [[adr:20261106-163402]] or ADR 20261106-163402, whether or not it exists. */
  decisionKey(text: string): string | undefined {
    const m = /^adr(?::\s*|[ \u00a0])(\d{8}-\d{6})$/i.exec(text.trim());
    return m ? decisionKey(m[1]) : undefined;
  }

  /**
   * The key a heading reference names: DESIGN#outline, DESIGN.md#Outline and
   * docs/DESIGN.md#outline are docs/DESIGN.md#outline. A file that does not resolve
   * names nothing, unless it is written as a Markdown path, which is then missing.
   */
  headingKey(file: string, heading: string): string | undefined {
    const found = this.file(file);
    if (found) return `${found}#${slug(heading)}`;
    return MARKDOWN.test(file) ? `${file.replace(/^\.\//, "")}#${slug(heading)}` : undefined;
  }

  /** A missing item or heading: where it was looked for, for its card. */
  lookedIn(key: string): string[] {
    if (isDecisionKey(key)) return [DECISIONS_DIR];
    const heading = key.indexOf("#");
    if (heading >= 0) return [key.slice(0, heading)];
    const prefix = prefixOf(key);
    return [...new Set(this.items.filter((i) => prefixOf(i.key) === prefix).map((i) => i.file))];
  }
}
