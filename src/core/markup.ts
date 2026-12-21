// Turns a message's markdown into HTML, marking references for hover cards:
// [[T1]] terms, [[D3]] decisions, ticket keys, path:line, and term words found by
// spelling, with the terms server's matcher (src/core/termMatch.ts), so a word
// looks as it does in the editor, in the user's messages and Claude's replies
// alike; hints at near matches (src/core/nearMatch.ts) in the user's messages
// only. Inline code is a word mentioned as a word, left as code, as the terms
// server leaves it. Document references (P13, [[P13]],
// [[DESIGN#outline]], DESIGN.md#outline, [[adr:20261106-163402]] and
// ADR 20261106-163402 for a decision file) resolve against the items the project's
// Markdown files define (src/core/documents.ts). Text written without the markup
// instructions, as in a CLI session, is read for plain forms too (dec 3, D3, T6)
// where they name an item that exists, and for terms by spelling.
// ```mermaid fences become diagrams; other fences are coloured by the highlight
// function the page passes in (src/core/highlight.ts).
// Runs in the webview; kept free of DOM and VS Code so tests run in Node.

import markdownit, { type Env as MdEnv, type MarkdownIt, type Token } from "markdown-it";
import { bindDiagram } from "./diagram.ts";
import { DocumentIndex, isDecisionKey, outsideFences } from "./documents.ts";
import { messageKey } from "./history.ts";
import { BARE_ISSUE, ISSUE_URL, issueRef, parseIssueKey, QUALIFIED_ISSUE } from "./issues.ts";
import { findNear, inflectedUses, type NearRule, nearHints, nearRules } from "./nearMatch.ts";
import { isRetired, rules as termRules, type Rule, scanLine, splitLines, type TermHit } from "./termMatch.ts";
import { ticketLink } from "./tickets.ts";
import type { DocItem, MarkupSettings, Snapshot, TermEntry } from "./types.ts";

// "file" is a name that may be a file (scratch.txt, src/x.ts). The webview asks the
// extension which exist and turns only those into "path" links.
// "hint" is a near match of a term word: an inflection of a retired word or a typo.
export type RefKind = "term" | "decision" | "message" | "side" | "ticket" | "path" | "file" | "document" | "retired" | "hint" | "unknown";

export interface RefMeta {
  kind: RefKind;
  /** T1, D3, PLT-12, P13, DESIGN.md#outline, a path, or the unknown name. */
  key: string;
  /** A document reference to an item no file defines: shown as an error. */
  missing?: boolean;
  /** An issue written as #12: shown as a reference only once the host says it exists. */
  bare?: boolean;
  /** A word of an open term entry, found by spelling. */
  open?: boolean;
  /** For a hint: the entry's word it looks like, and how. */
  word?: string;
  near?: "inflection" | "typo";
  /** Text shown in the reply. */
  label: string;
  line?: number;
}

const WIKI = String.raw`\[\[([^\[\]\n]{1,80})\]\]`;
// A file name has an extension (notes.md), or is a dotfile (.gitignore, .env.local)
// that does not end in a dot, so a full stop after it stays outside.
const NAME = String.raw`(?:[\w@-][\w.@-]*\.[A-Za-z]\w{0,7}|\.[A-Za-z_](?:[\w.@-]*[\w@-])?)`;
const FILE = String.raw`(?:~\/|\.{1,2}\/|\/)?(?:[\w.@-]+\/)*${NAME}`;
const PATH = String.raw`(${FILE}):(\d+)(?::\d+)?`;
/** A file and a heading's anchor in it: DESIGN.md#outline. */
const ANCHOR = String.raw`${FILE}#[\p{L}\p{N}_-]+`;
const WHOLE_ANCHOR = new RegExp(`^(${FILE})#([\\p{L}\\p{N}_-]+)$`, "u");
/** A folder or file name in an `@` mention: may start with a dot, never ends with one, so a full stop stays outside. */
const SEGMENT = String.raw`\.?[\w@-](?:[\w.@-]*[\w@-])?`;
/**
 * `@path` as Claude Code reads it, quoted when the path has a space: a file or a
 * folder the message brings along. A folder needs no extension and may end in `/`.
 */
const MENTION = String.raw`@(?:"[^"\n]{1,200}"|(?:~\/|\.{1,2}\/|\/)?${SEGMENT}(?:\/${SEGMENT})*\/?)`;
const TICKET = String.raw`([A-Z][A-Z0-9]{1,9})-(\d{1,7})`;
/** How the CLI writes a decision or a term without the markup instructions; the case is checked after. */
const PLAIN = String.raw`\/?dec\s+\d{1,5}|[DT]\d{1,5}`;
/** A lasting decision cited plainly: ADR 20261106-163402. The case is checked after. */
const ADR = String.raw`ADR[ \u00a0]\d{8}-\d{6}`;
const NOT_WORD_BEFORE = String.raw`(?<![\p{L}\p{N}_/.~-])`;
const NOT_WORD_AFTER = String.raw`(?![\p{L}\p{N}_])`;
/** Not after a word, nor an entity's & or another # or !: &#123; and ##12 are not issues. */
const NOT_BARE_BEFORE = String.raw`(?<![\p{L}\p{N}_/.~&#!-])`;
const WHOLE_PATH = new RegExp(`^${PATH}$`, "u");
const WHOLE_FILE = new RegExp(`^${FILE}$`, "u");
/** Keys that look like tickets but are not. */
const NOT_TICKETS = new Set(["UTF", "ISO", "SHA", "CVE", "RFC", "GPT", "HTTP", "TLS", "ES", "IEEE"]);

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** A term word as a pattern: runs of spaces match any spacing, a * ending any ending. */
function wordPattern(word: string): string {
  return word
    .trim()
    .split(/\s+/)
    .map((part) =>
      part.endsWith("*") ? escapeRegExp(part.slice(0, -1)) + String.raw`[\p{L}\p{N}]*` : escapeRegExp(part),
    )
    .join(String.raw`\s+`);
}

export function findTerm(snapshot: Snapshot, name: string): TermEntry | undefined {
  const wanted = name.trim().toLowerCase();
  return snapshot.terms.find((t) => t.term.toLowerCase() === wanted || t.rec.toLowerCase() === wanted);
}

/** Marks a reference to an open entry, so it is coloured as the editor colours an open entry's words. */
function openFlag(entry: TermEntry | undefined): { open?: true } {
  return entry?.status === "open" ? { open: true } : {};
}

function resolveWiki(inner: string, snapshot: Snapshot, docs: DocumentIndex): RefMeta {
  const label = inner.trim();
  // Shown by name: the number is a local shortcut, and the card shows it.
  // Numbers are read as numbers, so [[M07]] is M7 and is checked as M7.
  const term = /^T(\d+)$/i.exec(label);
  if (term) {
    const id = Number(term[1]);
    const entry = snapshot.terms.find((t) => t.id === id);
    return { kind: "term", key: `T${id}`, label: entry?.term || entry?.rec || `T${id}`, ...openFlag(entry) };
  }
  const message = /^M(\d+)$/i.exec(label);
  if (message) return { kind: "message", key: `M${Number(message[1])}`, label: `M${Number(message[1])}` };
  // ADR 20261218-170606: message 3 of side discussion S1.
  const sideMessage = /^S(\d+)\.M(\d+)$/i.exec(label);
  if (sideMessage) {
    const key = messageKey(Number(sideMessage[2]), Number(sideMessage[1]));
    return { kind: "message", key, label: key };
  }
  const side = /^S(\d+)$/i.exec(label);
  if (side) return { kind: "side", key: `S${Number(side[1])}`, label: `S${Number(side[1])}` };
  const decision = /^(?:D|#)(\d+)$/i.exec(label);
  if (decision) return { kind: "decision", key: `D${Number(decision[1])}`, label: `D${Number(decision[1])}` };
  const adr = /^adr:/i.test(label) ? docs.decisionKey(label) : undefined;
  if (adr) return documentRef(adr, docs, label);
  const item = docs.itemKey(label);
  if (item) return documentRef(item, docs, item);
  const hash = label.indexOf("#");
  const heading = hash > 0 ? docs.headingKey(label.slice(0, hash), label.slice(hash + 1)) : undefined;
  if (heading) return documentRef(heading, docs, label);
  const named = findTerm(snapshot, label);
  if (named) return { kind: "term", key: `T${named.id}`, label, ...openFlag(named) };
  return { kind: "unknown", key: label, label };
}

/** A heading or a decision reads as its title, as a term reads as its name; anything missing as written. */
function documentRef(key: string, docs: DocumentIndex, label: string): RefMeta {
  const item = docs.get(key);
  if (!item) return { kind: "document", key, label, missing: true };
  return { kind: "document", key, label: key.includes("#") || item.decision ? item.text : label };
}

function isTicketPrefix(prefix: string, settings: MarkupSettings): boolean {
  if (prefix !== prefix.toUpperCase()) return false;
  const allowed = settings.ticketPrefixes;
  return allowed.length > 0 ? allowed.includes(prefix) : !NOT_TICKETS.has(prefix);
}

/**
 * ADR 20261216-144055: in a document a key is a ticket where its prefix is listed
 * (any, with none listed) or it has a record, as a ticket linked from another
 * project does. ADR 20261218-134952: the panel reads keys by the same rule.
 */
function isTicket(key: string, settings: MarkupSettings): boolean {
  return isTicketPrefix(key.split("-")[0], settings) || settings.recorded?.has(key) === true;
}

/** The keys among KEYS that count as tickets only through their record, sorted. */
export function recordOnlyKeys(keys: Iterable<string>, settings: MarkupSettings): string[] {
  return [...keys].filter((k) => TICKET_KEY.test(k) && !isTicketPrefix(k.split("-")[0], settings)).sort();
}

const TICKETS = new RegExp(`${NOT_WORD_BEFORE}${TICKET}${NOT_WORD_AFTER}`, "gu");
const TICKET_KEY = new RegExp(`^${TICKET}$`);

/** The ticket keys in a text, each once, in the order they first appear; the same keys the panel links. */
export function findTickets(text: string, settings: MarkupSettings, keepBare: (key: string) => boolean = () => true): string[] {
  const keys = new Set<string>();
  for (const m of ticketMentions(text, settings)) if (!m.bare || keepBare(m.key)) keys.add(m.key);
  return [...keys];
}

export interface TicketMention {
  key: string;
  /** As written: PLT-12, #12, group/project#12 or a link. */
  raw: string;
  /** Written only as a bare #12, here and everywhere else in the text. */
  bare: boolean;
}

/** The tickets a text cites, each once, in the order they first appear, with how each was first written. */
export function ticketMentions(text: string, settings: MarkupSettings): TicketMention[] {
  const found = new Map<string, TicketMention>();
  const issues = issuePattern(settings);
  if (!issues) {
    for (const m of text.matchAll(TICKETS)) if (isTicket(m[0], settings) && !found.has(m[0])) found.set(m[0], { key: m[0], raw: m[0], bare: false });
    return [...found.values()];
  }
  // A bare #12 in code is code: a colour, a step, an anchor; blanked so positions stay.
  const prose = text.replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`/g, (c) => " ".repeat(c.length));
  const all = new RegExp(`${NOT_WORD_BEFORE}(?<ticket>${TICKET})${NOT_WORD_AFTER}|${issues}`, "gu");
  for (const m of text.matchAll(all)) {
    const g = m.groups ?? {};
    if (g.ticket) {
      if (isTicket(g.ticket, settings) && !found.has(g.ticket)) found.set(g.ticket, { key: g.ticket, raw: g.ticket, bare: false });
      continue;
    }
    if (g.bare && prose.slice(m.index, m.index + g.bare.length) !== g.bare) continue;
    const raw = g.issueUrl ?? g.issue ?? g.bare;
    const ref = issueRef(raw, settings.issues);
    if (!ref) continue;
    const had = found.get(ref.key);
    if (!had) found.set(ref.key, { key: ref.key, raw, bare: ref.bare });
    else if (had.bare && !ref.bare) had.bare = false;
  }
  return [...found.values()];
}

/**
 * The alternatives for GitHub and GitLab issues: a link to one on a known host, and,
 * when origin is such a repository, group/project#12 and a bare #12. Undefined outside one.
 */
function issuePattern(settings: MarkupSettings): string | undefined {
  const ctx = settings.issues;
  if (!ctx) return undefined;
  const parts = [`(?<issueUrl>${ISSUE_URL})${NOT_WORD_AFTER}`];
  if (ctx.origin) {
    parts.push(`${NOT_WORD_BEFORE}(?<issue>${QUALIFIED_ISSUE})${NOT_WORD_AFTER}`, `${NOT_BARE_BEFORE}(?<bare>${BARE_ISSUE})${NOT_WORD_AFTER}`);
  }
  return parts.join("|");
}

/** True when the prefix is one the settings ask to fetch on its own: listed in hitm.ticketPrefixes. */
export function isListedPrefix(key: string, settings: MarkupSettings): boolean {
  return settings.ticketPrefixes.includes(key.split("-")[0]);
}

class Scanner {
  private readonly regex: RegExp;
  /** Term words found by spelling, and their near matches: inflections, and hints when asked for; empty when not asked for. */
  private readonly words: Rule[];
  private readonly near: NearRule[];
  private readonly hints: boolean;
  private readonly snapshot: Snapshot;
  private readonly settings: MarkupSettings;
  private readonly docs: DocumentIndex;

  constructor(snapshot: Snapshot, settings: MarkupSettings, spelling: boolean, plain: boolean, hints: boolean) {
    this.snapshot = snapshot;
    this.settings = settings;
    this.docs = new DocumentIndex(snapshot.documents);
    // Plain item forms (P13) for the prefixes some file defines; matched by case after.
    const items = this.docs.prefixes.length ? String.raw`(?:${this.docs.prefixes.join("|")})\d{1,5}` : "";
    this.words = spelling ? termRules(snapshot.terms) : [];
    this.near = spelling ? nearRules(this.words) : [];
    this.hints = hints;
    const issues = issuePattern(settings);
    const parts = [
      `(?<wiki>${WIKI})`,
      ...(issues ? [issues] : []),
      ...(plain ? [`${NOT_WORD_BEFORE}(?<plain>${PLAIN})${NOT_WORD_AFTER}`] : []),
      `${NOT_WORD_BEFORE}(?<adr>${ADR})${NOT_WORD_AFTER}`,
      ...(items ? [`${NOT_WORD_BEFORE}(?<item>${items})${NOT_WORD_AFTER}`] : []),
      `${NOT_WORD_BEFORE}(?<anchor>${ANCHOR})${NOT_WORD_AFTER}`,
      `${NOT_WORD_BEFORE}(?<mention>${MENTION})(?![\p{L}\p{N}_]|:\d)`,
      `${NOT_WORD_BEFORE}(?<path>${PATH})${NOT_WORD_AFTER}`,
      `${NOT_WORD_BEFORE}(?<ticket>${TICKET})${NOT_WORD_AFTER}`,
      `${NOT_WORD_BEFORE}(?<file>${FILE})(?![\p{L}\p{N}_]|:\d)`,
    ];
    this.regex = new RegExp(parts.join("|"), "giu");
  }

  /**
   * Splits text into plain strings and references. With SPELL, term words are found
   * by spelling in the text between references, as the scanner was asked to.
   */
  scan(text: string, spell = true): Array<string | RefMeta> {
    const out: Array<string | RefMeta> = [];
    const plain = (part: string) => (spell && this.words.length ? out.push(...this.spell(part)) : out.push(part));
    let last = 0;
    this.regex.lastIndex = 0;
    for (let m = this.regex.exec(text); m; m = this.regex.exec(text)) {
      const ref = this.toRef(m);
      if (!ref) continue;
      const start = m.index - this.termBefore(ref, m[0], text.slice(last, m.index));
      if (start > last) plain(text.slice(last, start));
      if (start < m.index) ref.label = text.slice(start, m.index).trimEnd();
      out.push(ref);
      last = m.index + m[0].length;
    }
    if (last < text.length) plain(text.slice(last));
    return out;
  }

  /**
   * Term words in TEXT as the terms server finds them in prose: settled terms,
   * retired words and open entries' words, then in what those leave inflections of
   * terms and open entries' words, which read as their word (P82), and hints at
   * near matches when asked for.
   */
  private spell(text: string): Array<string | RefMeta> {
    const { hits, rest } = scanLine(this.words, text);
    const word = (h: TermHit): RefMeta =>
      isRetired(h.entry, h.word)
        ? { kind: "retired", key: `T${h.entry.id}`, label: h.matched }
        : { kind: "term", key: `T${h.entry.id}`, label: h.matched, ...openFlag(h.entry) };
    const found: Array<{ start: number; end: number; ref: RefMeta }> = hits.map((h) => ({ start: h.start, end: h.end, ref: word(h) }));
    if (this.near.length) {
      const near = findNear(this.near, { rest: [rest], lines: [text] }, undefined, this.hints);
      for (const h of inflectedUses(near)) found.push({ start: h.start, end: h.end, ref: word(h) });
      for (const h of this.hints ? nearHints(near) : []) {
        found.push({ start: h.start, end: h.end, ref: { kind: "hint", key: `T${h.entry.id}`, label: h.matched, word: h.word, near: h.kind } });
      }
      found.sort((a, b) => a.start - b.start);
    }
    const out: Array<string | RefMeta> = [];
    let last = 0;
    for (const { start, end, ref } of found) {
      if (start > last) out.push(text.slice(last, start));
      out.push(ref);
      last = end;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
  }

  /** Like scan, but each reference keeps its text exactly as typed, brackets and all. */
  scanAsTyped(text: string): Array<string | { ref: RefMeta; raw: string }> {
    const out: Array<string | { ref: RefMeta; raw: string }> = [];
    let last = 0;
    this.regex.lastIndex = 0;
    for (let m = this.regex.exec(text); m; m = this.regex.exec(text)) {
      const ref = this.toRef(m);
      if (!ref) continue;
      if (m.index > last) out.push(text.slice(last, m.index));
      out.push({ ref, raw: m[0] });
      last = m.index + m[0].length;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
  }

  /**
   * How much of the text before a [[T1]] is that term's own name ("hover card [[T1]]"),
   * so the name is marked and the number, which would repeat it, is dropped.
   */
  private termBefore(ref: RefMeta, raw: string, before: string): number {
    if (ref.kind !== "term" || !/^\[\[\s*T\d+\s*\]\]$/i.test(raw)) return 0;
    const entry = this.snapshot.terms.find((t) => `T${t.id}` === ref.key);
    const name = entry?.term || entry?.rec;
    if (!name) return 0;
    const hit = new RegExp(`${NOT_WORD_BEFORE}${wordPattern(name)}\\s+$`, "iu").exec(before);
    return hit ? hit[0].length : 0;
  }

  /**
   * `dec 3`, `/dec 3` or `D3` for a decision, `T6` for a term: only when the item
   * exists, since without the markup instructions these may mean something else.
   */
  private plainRef(raw: string): RefMeta | undefined {
    const decision = /^(?:\/?dec\s+|D)(\d+)$/.exec(raw);
    if (decision) {
      const id = Number(decision[1]);
      return this.snapshot.decisions.some((d) => d.id === id) ? { kind: "decision", key: `D${id}`, label: raw } : undefined;
    }
    const term = /^T(\d+)$/.exec(raw);
    if (!term) return undefined;
    const id = Number(term[1]);
    const entry = this.snapshot.terms.find((t) => t.id === id);
    return entry ? { kind: "term", key: `T${id}`, label: raw, ...openFlag(entry) } : undefined;
  }

  /**
   * An item written plainly (P13): only when a file defines it, and with the prefix
   * in capitals, since `P1` elsewhere often means something else, such as a priority.
   */
  private itemRef(raw: string): RefMeta | undefined {
    if (raw !== raw.toUpperCase()) return undefined;
    const key = this.docs.itemKey(raw);
    return key && this.docs.get(key) ? { kind: "document", key, label: raw } : undefined;
  }

  /**
   * A decision cited plainly (ADR 20261106-163402): only when its file exists and
   * ADR is in capitals, as an item written plainly is.
   */
  private adrRef(raw: string): RefMeta | undefined {
    if (!raw.startsWith("ADR")) return undefined;
    const key = this.docs.decisionKey(raw);
    return key && this.docs.get(key) ? { kind: "document", key, label: raw } : undefined;
  }

  /**
   * A path with an anchor (DESIGN.md#outline): a heading, when the path is one of the
   * project's Markdown files (red if it has no such heading); else a link to the
   * file, the anchor kept in the text.
   */
  anchorRef(raw: string): RefMeta | undefined {
    const m = WHOLE_ANCHOR.exec(raw);
    if (!m) return undefined;
    const file = this.docs.file(m[1]);
    if (!file) return { kind: "file", key: m[1], label: raw };
    const key = `${file}#${m[2].toLowerCase()}`;
    return this.docs.get(key) ? { kind: "document", key, label: raw } : { kind: "document", key, label: raw, missing: true };
  }

  /** A Markdown link's target that is a heading of a project file, as PLAN.md links DESIGN.md#outline. */
  linkRef(href: string): RefMeta | undefined {
    let target = href;
    try {
      target = decodeURI(href);
    } catch {
      // Left as written.
    }
    const ref = WHOLE_ANCHOR.test(target) ? this.anchorRef(target) : undefined;
    return ref?.kind === "document" ? ref : undefined;
  }

  /**
   * A GitHub or GitLab issue. docs/notes.md#12 is a heading of a project file, not
   * an issue in a repository called docs/notes.md.
   */
  private issueRef(raw: string): RefMeta | undefined {
    if (!raw.startsWith("http")) {
      const path = raw.replace(/[#!]\d+$/, "");
      if (path && this.docs.file(path)) return this.anchorRef(raw);
    }
    const ref = issueRef(raw, this.settings.issues);
    return ref && { kind: "ticket", key: ref.key, label: raw, ...(ref.bare ? { bare: true } : {}) };
  }

  /** A Markdown link's target that is an issue on a known host: the link becomes a ticket reference. */
  issueLink(href: string): RefMeta | undefined {
    if (!this.settings.issues || !/^https?:\/\//.test(href)) return undefined;
    const ref = issueRef(href, this.settings.issues);
    return ref && { kind: "ticket", key: ref.key, label: href };
  }

  /** What [[…]] names, as in a reply's text. */
  wiki(inner: string): RefMeta {
    return resolveWiki(inner, this.snapshot, this.docs);
  }

  private toRef(m: RegExpExecArray): RefMeta | undefined {
    const g = m.groups ?? {};
    if (g.wiki) return resolveWiki(g.wiki.slice(2, -2), this.snapshot, this.docs);
    if (g.issueUrl || g.issue || g.bare) return this.issueRef(g.issueUrl ?? g.issue ?? g.bare);
    if (g.plain) return this.plainRef(g.plain);
    if (g.adr) return this.adrRef(g.adr);
    if (g.item) return this.itemRef(g.item);
    if (g.anchor) return this.anchorRef(g.anchor);
    // The `@` and quotes stay in the text; the file is looked up without them.
    if (g.mention) return { kind: "file", key: g.mention.slice(1).replace(/^"(.*)"$/, "$1"), label: g.mention };
    if (g.path) {
      const parts = WHOLE_PATH.exec(g.path)!;
      return { kind: "path", key: parts[1], label: g.path, line: Number(parts[2]) };
    }
    if (g.ticket) {
      // The regex is case-insensitive for the term words; tickets need capitals.
      return isTicket(g.ticket, this.settings) ? { kind: "ticket", key: g.ticket, label: g.ticket } : undefined;
    }
    if (g.file) return { kind: "file", key: g.file, label: g.file };
    return undefined;
  }
}

/** What references can point at, by kind: T1, D3, M7, S2. A kind left out is not checked. */
export type Known = Partial<Record<"term" | "decision" | "message" | "side", Iterable<string>>>;

/**
 * A CSS selector for references to items that do not exist: [[M9]] before message 9,
 * [[D42]] with no decision 42, [[nothing]] naming no term, tickets the tracker says
 * do not exist. A selector rather than a class set when a reply is drawn, so a
 * mention written before its item turns normal as soon as the item exists.
 */
export function missingSelector(known: Known, missingTickets: Iterable<string> = []): string {
  const keys = (list: Iterable<string>) => [...list].map((k) => `[data-key="${k.replace(/["\\]/g, "\\$&")}"]`);
  // A missing document reference is marked as it is drawn: the page draws the
  // conversation again when a Markdown file changes.
  const parts = [".ref-unknown", ".ref-missing"];
  for (const [kind, list] of Object.entries(known)) {
    const present = keys(list);
    parts.push(present.length ? `.ref-${kind}:not(${present.join(", ")})` : `.ref-${kind}`);
  }
  const tickets = keys(missingTickets);
  // A bare #12 that does not exist was never meant as an issue: it is not an error.
  if (tickets.length) parts.push(`.ref-ticket:not(.ref-bare):is(${tickets.join(", ")})`);
  return parts.join(",\n");
}

/** A CSS selector for bare #12 references the host has not confirmed: drawn as plain text. */
export function unconfirmedSelector(confirmed: Iterable<string>): string {
  const present = [...confirmed].map((k) => `[data-key="${k.replace(/["\\]/g, "\\$&")}"]`);
  return present.length ? `.ref-bare:not(${present.join(", ")})` : ".ref-bare";
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function refHtml(ref: RefMeta, settings: MarkupSettings, inner?: string): string {
  const content = inner ?? escapeHtml(ref.label);
  // Not a .ref until the extension says the file exists, so it gets no card or link yet.
  if (ref.kind === "file") return `<span class="maybe-file" data-key="${escapeHtml(ref.key)}">${content}</span>`;
  return `${refOpen(ref, settings)}${content}</span>`;
}

/** A reference element's attributes, unescaped: the same in text and in a drawn diagram. */
export function refAttrs(ref: RefMeta, settings: MarkupSettings): Record<string, string> {
  const attrs: Record<string, string> = {
    class: `ref ref-${ref.kind}${ref.missing ? " ref-missing" : ""}${ref.bare ? " ref-bare" : ""}${ref.open ? " ref-open" : ""}`,
    "data-kind": ref.kind,
    "data-key": ref.key,
  };
  if (ref.word !== undefined) attrs["data-word"] = ref.word;
  if (ref.near) attrs["data-near"] = ref.near;
  if (ref.line !== undefined) attrs["data-line"] = String(ref.line);
  const url = ref.kind === "ticket" ? ticketLink(ref.key, settings.ticketUrl) : undefined;
  if (url) attrs["data-url"] = url;
  attrs.tabindex = "0";
  return attrs;
}

function refOpen(ref: RefMeta, settings: MarkupSettings): string {
  const attrs = Object.entries(refAttrs(ref, settings)).map(([k, v]) => `${k}="${escapeHtml(v)}"`);
  return `<span ${attrs.join(" ")}>`;
}

interface Env extends MdEnv {
  scanner?: Scanner;
}

function refsRule(md: MarkdownIt) {
  md.core.ruler.push("hitm_refs", (state) => {
    const scanner = (state.env as Env).scanner;
    if (!scanner) return;
    // Words in a > quote are someone else's wording, so they are not found by
    // spelling there, as the terms server and `terms index` skip quotes.
    let quoted = 0;
    for (const block of state.tokens) {
      if (block.type === "blockquote_open") quoted++;
      if (block.type === "blockquote_close") quoted--;
      if (block.type !== "inline" || !block.children) continue;
      const children: Token[] = [];
      let linkDepth = 0;
      /** In a Markdown link to a heading of a declared document, which becomes a reference around its text. */
      let docLink = false;
      for (const token of block.children) {
        if (token.type === "link_open" && linkDepth === 0) {
          const href = String(token.attrGet("href") ?? "");
          const ref = scanner.linkRef(href) ?? scanner.issueLink(href);
          if (ref) {
            const open = new state.Token("hitm_ref_open", "", 1);
            open.meta = ref as unknown as Record<string, unknown>;
            children.push(open);
            docLink = true;
            linkDepth++;
            continue;
          }
        }
        if (token.type === "link_close" && docLink && linkDepth === 1) {
          children.push(new state.Token("hitm_ref_close", "", -1));
          docLink = false;
          linkDepth--;
          continue;
        }
        if (token.type === "link_open") linkDepth++;
        if (token.type === "link_close") linkDepth--;
        if (linkDepth > 0) {
          children.push(token);
          continue;
        }
        if (token.type === "text") {
          for (const part of scanner.scan(token.content, quoted === 0)) {
            if (typeof part === "string") {
              const text = new state.Token("text", "", 0);
              text.content = part;
              children.push(text);
            } else {
              const ref = new state.Token("hitm_ref", "", 0);
              ref.meta = part as unknown as Record<string, unknown>;
              children.push(ref);
            }
          }
          continue;
        }
        if (token.type === "code_inline") {
          const ref = WHOLE_ANCHOR.test(token.content) ? scanner.anchorRef(token.content) : codeRef(token.content);
          if (ref) {
            const t = new state.Token("hitm_code_ref", "", 0);
            t.meta = ref as unknown as Record<string, unknown>;
            t.content = token.content;
            children.push(t);
            continue;
          }
        }
        children.push(token);
      }
      block.children = children;
    }
  });
}

/** `path:line` or `dir/file.ext` in inline code becomes a file link. Other code stays code. */
function codeRef(content: string): RefMeta | undefined {
  const withLine = WHOLE_PATH.exec(content);
  if (withLine) return { kind: "path", key: withLine[1], label: content, line: Number(withLine[2]) };
  if (WHOLE_FILE.test(content)) return { kind: "file", key: content, label: content };
  return undefined;
}

/**
 * A diagram's placeholder. data-src keeps the source as written, for copying; when
 * its labels cite items ([[hover card]] in a box), data-draw is the source to draw
 * and data-refs the attributes of the references its marks number (src/core/diagram.ts).
 */
function diagramHtml(source: string, scanner: Scanner | undefined, settings: MarkupSettings): string {
  const bound = scanner
    ? bindDiagram(source, (inner) => {
        const ref = scanner.wiki(inner);
        return { ref: refAttrs(ref, settings), label: ref.label };
      })
    : undefined;
  const attrs = [`class="mermaid"`, `data-src="${escapeHtml(source)}"`];
  if (bound?.refs.length) attrs.push(`data-draw="${escapeHtml(bound.source)}"`, `data-refs="${escapeHtml(JSON.stringify(bound.refs))}"`);
  return `<div ${attrs.join(" ")}></div>\n`;
}

export interface RenderOptions {
  /** Mark term words by spelling, as the editor colours them; on unless turned off. */
  spelling?: boolean;
  /** Hint at near matches of term words, with spelling: only in the user's messages. */
  hints?: boolean;
  /** Written without the markup instructions, as in a CLI session: read plain forms (dec 3, D3, T6) too. */
  plain?: boolean;
}

export interface Markup {
  render(text: string, snapshot: Snapshot, options?: RenderOptions): string;
  /**
   * The composer's text as HTML with its references marked and nothing else: no
   * markdown, every character where it was typed, so it can be drawn behind the
   * text box and line up with it. Terms are not found by spelling here.
   */
  marks(text: string, snapshot: Snapshot): string;
}

/**
 * A fence's code as HTML, or "" to leave it plain (markdown-it then escapes it).
 * Only a tagged fence is coloured: guessing a language for an untagged one colours
 * prose and output as if they were code.
 */
export type Highlight = (code: string, lang: string) => string;

export function createMarkup(settings: MarkupSettings, highlight?: Highlight): Markup {
  const md = markdownit({
    html: false,
    linkify: true,
    breaks: false,
    highlight: (code, lang) => (lang && highlight ? highlight(code, lang) : ""),
  });
  refsRule(md);
  md.renderer.rules.hitm_ref = (tokens, idx) => refHtml(tokens[idx].meta as unknown as RefMeta, settings);
  md.renderer.rules.hitm_ref_open = (tokens, idx) => refOpen(tokens[idx].meta as unknown as RefMeta, settings);
  md.renderer.rules.hitm_ref_close = () => "</span>";
  md.renderer.rules.hitm_code_ref = (tokens, idx) =>
    refHtml(tokens[idx].meta as unknown as RefMeta, settings, `<code>${escapeHtml(tokens[idx].content)}</code>`);
  const fence = md.renderer.rules.fence!;
  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    if (token.info.trim().split(/\s+/)[0] === "mermaid") return diagramHtml(token.content, (env as Env).scanner, settings);
    return fence(tokens, idx, options, env, self);
  };

  let cached: { snapshot: Snapshot; scanners: Map<string, Scanner> } | undefined;
  const scannerFor = (snapshot: Snapshot, spelling: boolean, plain: boolean, hints: boolean) => {
    if (cached?.snapshot !== snapshot) cached = { snapshot, scanners: new Map() };
    const key = `${spelling}:${plain}:${hints}`;
    let scanner = cached.scanners.get(key);
    if (!scanner) {
      scanner = new Scanner(snapshot, settings, spelling, plain, hints);
      cached.scanners.set(key, scanner);
    }
    return scanner;
  };
  return {
    render(text, snapshot, options = {}) {
      const env: Env = { scanner: scannerFor(snapshot, options.spelling ?? true, options.plain ?? false, options.hints ?? false) };
      return md.render(text, env);
    },
    marks(text, snapshot) {
      return scannerFor(snapshot, false, false, false)
        .scanAsTyped(text)
        .map((part) => (typeof part === "string" ? escapeHtml(part) : refHtml({ ...part.ref, label: part.raw }, settings)))
        .join("");
    },
  };
}

/** A reference in a document's text: its line and columns (from 0, UTF-16 units, as LSP counts them). */
export interface FoundRef {
  line: number;
  start: number;
  end: number;
  ref: RefMeta;
}

/** The kinds a document a person wrote can cite (P68): the session's own (D3, M7, S2) mean nothing in a file. */
const IN_DOCUMENTS = new Set<RefKind>(["document", "ticket", "path", "file"]);
const CODE_SPAN = /`[^`\n]*`/g;

/**
 * The references in a Markdown file, read as the panel reads a reply: document
 * references, tickets and issues, file paths. Fenced code is code. Inline code is
 * a mention, left alone unless it is wholly a path or a heading
 * (`src/x.ts:12`, `DESIGN.md#outline`), as the panel links those. A bare #12 is
 * left out: only the host could say it is an issue. With MESSAGES, the text is a
 * message in a conversation, where the panel links a bare #12, so it counts. Whether
 * a ticket or a file exists is for the caller to check.
 */
export class DocumentReferences {
  private readonly scanner: Scanner;
  private readonly messages: boolean;

  constructor(items: DocItem[], settings: MarkupSettings, messages = false) {
    const snapshot: Snapshot = { sessionId: "", project: "", terms: [], decisions: [], documents: items };
    this.scanner = new Scanner(snapshot, settings, false, false, false);
    this.messages = messages;
  }

  find(text: string): FoundRef[] {
    const out: FoundRef[] = [];
    outsideFences(text).forEach((line, i) => {
      const codes: FoundRef[] = [];
      const prose = line.replace(CODE_SPAN, (span, at: number) => {
        const content = span.slice(1, -1);
        const ref = WHOLE_ANCHOR.test(content) ? this.scanner.anchorRef(content) : codeRef(content);
        if (ref) codes.push({ line: i, start: at + 1, end: at + span.length - 1, ref });
        return " ".repeat(span.length);
      });
      let col = 0;
      for (const part of this.scanner.scanAsTyped(prose)) {
        if (typeof part === "string") {
          col += part.length;
          continue;
        }
        if (IN_DOCUMENTS.has(part.ref.kind) && (this.messages || !part.ref.bare)) out.push({ line: i, start: col, end: col + part.raw.length, ref: part.ref });
        col += part.raw.length;
      }
      out.push(...codes);
    });
    return out.sort((a, b) => a.line - b.line || a.start - b.start);
  }
}

/** A decision cited in code or a commit message: [[adr:id]], or ADR id. The case of ADR is checked after. */
const CITED_ADR = new RegExp(String.raw`\[\[(?<wiki>\s*adr:[^\[\]\n]{1,80})\]\]|${NOT_WORD_BEFORE}(?<adr>${ADR})${NOT_WORD_AFTER}`, "giu");

/**
 * The decisions a file that is not Markdown cites (P36): `[[adr:id]]`, missing
 * when no file has the id, and `ADR id` where the file exists and in capitals, as
 * in a document. Anywhere in the file, comments and strings alike: the forms are
 * specific enough not to need the language's comment syntax. Nothing else is a
 * reference there.
 */
export function citedDecisions(text: string, docs: DocumentIndex): FoundRef[] {
  const out: FoundRef[] = [];
  splitLines(text).forEach((line, i) => {
    for (const m of line.matchAll(CITED_ADR)) {
      const { wiki, adr } = m.groups!;
      const key = docs.decisionKey(wiki ?? adr);
      if (!key || (adr && (!adr.startsWith("ADR") || !docs.get(key)))) continue;
      const ref: RefMeta = wiki ? documentRef(key, docs, wiki.trim()) : { kind: "document", key, label: adr };
      out.push({ line: i, start: m.index, end: m.index + m[0].length, ref });
    }
  });
  return out;
}

/** A place the references provider recorded in the index: [line from 1, column, text as typed, key, ...flags]. */
export type IndexedPlace = [number, number, string, string, ...string[]];

/**
 * The places the references provider (tools/places) recorded in a file or a message,
 * judged as DocumentReferences judges what it reads, with the project's items and the
 * user's settings: the provider records every form without them.
 * ADR 20261221-091336 (amended): ticket keys count by the prefixes and the records,
 * plain items and ADRs only where they exist, a heading's file is resolved against the
 * project's files, and an issue counts on a host known as a forge.
 */
export function citedPlaces(places: IndexedPlace[], docs: DocumentIndex, settings: MarkupSettings): FoundRef[] {
  const out: FoundRef[] = [];
  for (const [line, column, text, key, ...flags] of places) {
    const ref = judgedPlace(text, key, flags, docs, settings);
    if (ref) out.push({ line: line - 1, start: column, end: column + text.length, ref });
  }
  return out;
}

function judgedPlace(text: string, key: string, flags: string[], docs: DocumentIndex, settings: MarkupSettings): RefMeta | undefined {
  const plain = flags.includes("plain");
  const inner = text.replace(/^\[\[|\]\]$/g, "").trim();
  if (isDecisionKey(key)) {
    if (plain) return docs.get(key) ? { kind: "document", key, label: text } : undefined;
    return documentRef(key, docs, inner);
  }
  const issue = parseIssueKey(key);
  if (issue) {
    if (!settings.issues?.hosts[issue.host]) return undefined;
    return { kind: "ticket", key, label: text, ...(flags.includes("bare") ? { bare: true } : {}) };
  }
  if (TICKET_KEY.test(key)) return isTicket(key, settings) ? { kind: "ticket", key, label: text } : undefined;
  const hash = key.indexOf("#");
  if (hash > 0) {
    const file = key.slice(0, hash);
    const anchor = key.slice(hash + 1);
    if (!plain) {
      const heading = docs.headingKey(file, anchor);
      return heading ? documentRef(heading, docs, inner) : undefined;
    }
    // As anchorRef: a heading only in one of the project's Markdown files, red when it has no such heading.
    const found = docs.file(file);
    if (!found) return undefined;
    const heading = `${found}#${anchor}`;
    return docs.get(heading) ? { kind: "document", key: heading, label: text } : { kind: "document", key: heading, label: text, missing: true };
  }
  const item = docs.itemKey(key);
  if (!item) return undefined;
  if (plain) return docs.get(item) ? { kind: "document", key: item, label: text } : undefined;
  return documentRef(item, docs, item);
}
