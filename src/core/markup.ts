// Turns a message's markdown into HTML, marking references for hover cards:
// [[T1]] terms, [[D3]] decisions, ticket keys, path:line and, in the user's
// messages only, settled or retired term words found by spelling. Claude knows
// what it means, so in its replies a term is marked only where it cites one.
// Inline code holding exactly a retired word is that word mentioned as a word,
// so it is marked as retired everywhere. Text written without the markup
// instructions, as in a CLI session, is read for plain forms too (dec 3, D3, T6)
// where they name an item that exists, and for terms by spelling.
// ```mermaid fences become diagrams; other fences are coloured by the highlight
// function the page passes in (src/core/highlight.ts).
// Runs in the webview; kept free of DOM and VS Code so tests run in Node.

import markdownit, { type Env as MdEnv, type MarkdownIt, type Token } from "markdown-it";
import type { MarkupSettings, Snapshot, TermEntry } from "./types.ts";

// "file" is a name that may be a file (scratch.txt, src/x.ts). The webview asks the
// extension which exist and turns only those into "path" links.
export type RefKind = "term" | "decision" | "message" | "side" | "ticket" | "path" | "file" | "retired" | "unknown";

export interface RefMeta {
  kind: RefKind;
  /** T1, D3, PLT-12, a path, or the unknown name. */
  key: string;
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
const NOT_WORD_BEFORE = String.raw`(?<![\p{L}\p{N}_/.~-])`;
const NOT_WORD_AFTER = String.raw`(?![\p{L}\p{N}_])`;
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

interface WordRule {
  pattern: string;
  entry: TermEntry;
  retired: boolean;
}

function wordRules(snapshot: Snapshot): WordRule[] {
  const rules: WordRule[] = [];
  for (const entry of snapshot.terms) {
    if (entry.status !== "settled" || !entry.term) continue;
    rules.push({ pattern: wordPattern(entry.term), entry, retired: false });
    for (const word of entry.words) {
      if (word.toLowerCase() !== entry.term.toLowerCase()) {
        rules.push({ pattern: wordPattern(word), entry, retired: true });
      }
    }
  }
  // Longest first, so "hover card" wins over "card".
  return rules.sort((a, b) => b.pattern.length - a.pattern.length);
}

export function findTerm(snapshot: Snapshot, name: string): TermEntry | undefined {
  const wanted = name.trim().toLowerCase();
  return snapshot.terms.find((t) => t.term.toLowerCase() === wanted || t.rec.toLowerCase() === wanted);
}

function resolveWiki(inner: string, snapshot: Snapshot): RefMeta {
  const label = inner.trim();
  // Shown by name: the number is a local shortcut, and the card shows it.
  // Numbers are read as numbers, so [[M07]] is M7 and is checked as M7.
  const term = /^T(\d+)$/i.exec(label);
  if (term) {
    const id = Number(term[1]);
    const entry = snapshot.terms.find((t) => t.id === id);
    return { kind: "term", key: `T${id}`, label: entry?.term || entry?.rec || `T${id}` };
  }
  const message = /^M(\d+)$/i.exec(label);
  if (message) return { kind: "message", key: `M${Number(message[1])}`, label: `M${Number(message[1])}` };
  const side = /^S(\d+)$/i.exec(label);
  if (side) return { kind: "side", key: `S${Number(side[1])}`, label: `S${Number(side[1])}` };
  const decision = /^(?:D|#)(\d+)$/i.exec(label);
  if (decision) return { kind: "decision", key: `D${Number(decision[1])}`, label: `D${Number(decision[1])}` };
  const named = findTerm(snapshot, label);
  if (named) return { kind: "term", key: `T${named.id}`, label };
  return { kind: "unknown", key: label, label };
}

function isTicketPrefix(prefix: string, settings: MarkupSettings): boolean {
  if (prefix !== prefix.toUpperCase()) return false;
  const allowed = settings.ticketPrefixes;
  return allowed.length > 0 ? allowed.includes(prefix) : !NOT_TICKETS.has(prefix);
}

const TICKETS = new RegExp(`${NOT_WORD_BEFORE}${TICKET}${NOT_WORD_AFTER}`, "gu");

/** The ticket keys in a text, each once, in the order they first appear; the same keys the panel links. */
export function findTickets(text: string, settings: MarkupSettings): string[] {
  const keys = new Set<string>();
  for (const m of text.matchAll(TICKETS)) if (isTicketPrefix(m[1], settings)) keys.add(m[0]);
  return [...keys];
}

/** True when the prefix is one the settings ask to fetch on its own: listed in hitm.ticketPrefixes. */
export function isListedPrefix(key: string, settings: MarkupSettings): boolean {
  return settings.ticketPrefixes.includes(key.split("-")[0]);
}

class Scanner {
  private readonly regex: RegExp;
  private readonly rules: WordRule[];
  private readonly retired: Array<{ whole: RegExp; entry: TermEntry }>;
  private readonly snapshot: Snapshot;
  private readonly settings: MarkupSettings;

  constructor(snapshot: Snapshot, settings: MarkupSettings, spelling: boolean, plain: boolean) {
    this.snapshot = snapshot;
    this.settings = settings;
    const all = wordRules(snapshot);
    this.rules = spelling ? all : [];
    this.retired = all
      .filter((rule) => rule.retired)
      .map((rule) => ({ whole: new RegExp(`^${rule.pattern}$`, "iu"), entry: rule.entry }));
    const parts = [
      `(?<wiki>${WIKI})`,
      ...(plain ? [`${NOT_WORD_BEFORE}(?<plain>${PLAIN})${NOT_WORD_AFTER}`] : []),
      `${NOT_WORD_BEFORE}(?<mention>${MENTION})(?![\p{L}\p{N}_]|:\d)`,
      `${NOT_WORD_BEFORE}(?<path>${PATH})${NOT_WORD_AFTER}`,
      `${NOT_WORD_BEFORE}(?<ticket>${TICKET})${NOT_WORD_AFTER}`,
      `${NOT_WORD_BEFORE}(?<file>${FILE})(?![\p{L}\p{N}_]|:\d)`,
    ];
    this.rules.forEach((rule, i) => parts.push(`${NOT_WORD_BEFORE}(?<w${i}>${rule.pattern})${NOT_WORD_AFTER}`));
    this.regex = new RegExp(parts.join("|"), "giu");
  }

  /** Splits text into plain strings and references. */
  scan(text: string): Array<string | RefMeta> {
    const out: Array<string | RefMeta> = [];
    let last = 0;
    this.regex.lastIndex = 0;
    for (let m = this.regex.exec(text); m; m = this.regex.exec(text)) {
      const ref = this.toRef(m);
      if (!ref) continue;
      const start = m.index - this.termBefore(ref, m[0], text.slice(last, m.index));
      if (start > last) out.push(text.slice(last, start));
      if (start < m.index) ref.label = text.slice(start, m.index).trimEnd();
      out.push(ref);
      last = m.index + m[0].length;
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
    return this.snapshot.terms.some((t) => t.id === id) ? { kind: "term", key: `T${id}`, label: raw } : undefined;
  }

  /** A retired word mentioned as a word, in inline code. */
  retiredWord(code: string): RefMeta | undefined {
    const text = code.trim();
    const hit = this.retired.find((r) => r.whole.test(text));
    return hit && { kind: "retired", key: `T${hit.entry.id}`, label: text };
  }

  private toRef(m: RegExpExecArray): RefMeta | undefined {
    const g = m.groups ?? {};
    if (g.wiki) return resolveWiki(g.wiki.slice(2, -2), this.snapshot);
    if (g.plain) return this.plainRef(g.plain);
    // The `@` and quotes stay in the text; the file is looked up without them.
    if (g.mention) return { kind: "file", key: g.mention.slice(1).replace(/^"(.*)"$/, "$1"), label: g.mention };
    if (g.path) {
      const parts = WHOLE_PATH.exec(g.path)!;
      return { kind: "path", key: parts[1], label: g.path, line: Number(parts[2]) };
    }
    if (g.ticket) {
      // The regex is case-insensitive for the term words; tickets need capitals.
      const prefix = g.ticket.split("-")[0];
      return isTicketPrefix(prefix, this.settings) ? { kind: "ticket", key: g.ticket, label: g.ticket } : undefined;
    }
    if (g.file) return { kind: "file", key: g.file, label: g.file };
    for (let i = 0; i < this.rules.length; i++) {
      const word = g[`w${i}`];
      if (word) {
        const rule = this.rules[i];
        return { kind: rule.retired ? "retired" : "term", key: `T${rule.entry.id}`, label: word };
      }
    }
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
  const parts = [".ref-unknown"];
  for (const [kind, list] of Object.entries(known)) {
    const present = keys(list);
    parts.push(present.length ? `.ref-${kind}:not(${present.join(", ")})` : `.ref-${kind}`);
  }
  const tickets = keys(missingTickets);
  if (tickets.length) parts.push(`.ref-ticket:is(${tickets.join(", ")})`);
  return parts.join(",\n");
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function refHtml(ref: RefMeta, settings: MarkupSettings, inner?: string): string {
  const content = inner ?? escapeHtml(ref.label);
  // Not a .ref until the extension says the file exists, so it gets no card or link yet.
  if (ref.kind === "file") return `<span class="maybe-file" data-key="${escapeHtml(ref.key)}">${content}</span>`;
  const attrs = [`class="ref ref-${ref.kind}"`, `data-kind="${ref.kind}"`, `data-key="${escapeHtml(ref.key)}"`];
  if (ref.line !== undefined) attrs.push(`data-line="${ref.line}"`);
  if (ref.kind === "ticket" && settings.ticketUrl) {
    attrs.push(`data-url="${escapeHtml(settings.ticketUrl.replace("{key}", encodeURIComponent(ref.key)))}"`);
  }
  attrs.push(`tabindex="0"`);
  return `<span ${attrs.join(" ")}>${content}</span>`;
}

interface Env extends MdEnv {
  scanner?: Scanner;
}

function refsRule(md: MarkdownIt) {
  md.core.ruler.push("hitm_refs", (state) => {
    const scanner = (state.env as Env).scanner;
    if (!scanner) return;
    for (const block of state.tokens) {
      if (block.type !== "inline" || !block.children) continue;
      const children: Token[] = [];
      let linkDepth = 0;
      for (const token of block.children) {
        if (token.type === "link_open") linkDepth++;
        if (token.type === "link_close") linkDepth--;
        if (linkDepth > 0) {
          children.push(token);
          continue;
        }
        if (token.type === "text") {
          for (const part of scanner.scan(token.content)) {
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
          const ref = codeRef(token.content);
          if (ref) {
            const t = new state.Token("hitm_code_ref", "", 0);
            t.meta = ref as unknown as Record<string, unknown>;
            t.content = token.content;
            children.push(t);
            continue;
          }
          // Shown without the code box: the underline already marks it as a word.
          const retired = scanner.retiredWord(token.content);
          if (retired) {
            const t = new state.Token("hitm_ref", "", 0);
            t.meta = retired as unknown as Record<string, unknown>;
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

export interface RenderOptions {
  /** Mark settled and retired term words by spelling: for the user's messages, not Claude's. */
  spelling?: boolean;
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
  md.renderer.rules.hitm_code_ref = (tokens, idx) =>
    refHtml(tokens[idx].meta as unknown as RefMeta, settings, `<code>${escapeHtml(tokens[idx].content)}</code>`);
  const fence = md.renderer.rules.fence!;
  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    if (token.info.trim().split(/\s+/)[0] === "mermaid") {
      return `<div class="mermaid" data-src="${escapeHtml(token.content)}"></div>\n`;
    }
    return fence(tokens, idx, options, env, self);
  };

  let cached: { snapshot: Snapshot; scanners: Map<string, Scanner> } | undefined;
  const scannerFor = (snapshot: Snapshot, spelling: boolean, plain: boolean) => {
    if (cached?.snapshot !== snapshot) cached = { snapshot, scanners: new Map() };
    const key = `${spelling}:${plain}`;
    let scanner = cached.scanners.get(key);
    if (!scanner) {
      scanner = new Scanner(snapshot, settings, spelling, plain);
      cached.scanners.set(key, scanner);
    }
    return scanner;
  };
  return {
    render(text, snapshot, options = {}) {
      const env: Env = { scanner: scannerFor(snapshot, options.spelling ?? false, options.plain ?? false) };
      return md.render(text, env);
    },
    marks(text, snapshot) {
      return scannerFor(snapshot, false, false)
        .scanAsTyped(text)
        .map((part) => (typeof part === "string" ? escapeHtml(part) : refHtml({ ...part.ref, label: part.raw }, settings)))
        .join("");
    },
  };
}
