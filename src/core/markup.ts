// Turns a reply's markdown into HTML, marking references for hover cards:
// [[T1]] terms, [[D3]] decisions, ticket keys, path:line, and settled or
// retired term words found in plain text. ```mermaid fences become diagrams.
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
const TICKET = String.raw`([A-Z][A-Z0-9]{1,9})-(\d{1,7})`;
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
  const term = /^T(\d+)$/i.exec(label);
  if (term) return { kind: "term", key: `T${term[1]}`, label: `T${term[1]}` };
  const message = /^M(\d+)$/i.exec(label);
  if (message) return { kind: "message", key: `M${message[1]}`, label: `M${message[1]}` };
  const side = /^S(\d+)$/i.exec(label);
  if (side) return { kind: "side", key: `S${side[1]}`, label: `S${side[1]}` };
  const decision = /^(?:D|#)(\d+)$/i.exec(label);
  if (decision) return { kind: "decision", key: `D${decision[1]}`, label: `D${decision[1]}` };
  const named = findTerm(snapshot, label);
  if (named) return { kind: "term", key: `T${named.id}`, label };
  return { kind: "unknown", key: label, label };
}

class Scanner {
  private readonly regex: RegExp;
  private readonly rules: WordRule[];
  private readonly snapshot: Snapshot;
  private readonly settings: MarkupSettings;

  constructor(snapshot: Snapshot, settings: MarkupSettings) {
    this.snapshot = snapshot;
    this.settings = settings;
    this.rules = wordRules(snapshot);
    const parts = [
      `(?<wiki>${WIKI})`,
      `${NOT_WORD_BEFORE}(?<path>${PATH})${NOT_WORD_AFTER}`,
      `${NOT_WORD_BEFORE}(?<ticket>${TICKET})${NOT_WORD_AFTER}`,
      `${NOT_WORD_BEFORE}(?<file>${FILE})(?![\p{L}\p{N}_]|:\d)`,
    ];
    this.rules.forEach((rule, i) => parts.push(`${NOT_WORD_BEFORE}(?<w${i}>${rule.pattern})${NOT_WORD_AFTER}`));
    this.regex = new RegExp(parts.join("|"), "giu");
  }

  private isTicket(prefix: string): boolean {
    if (prefix !== prefix.toUpperCase()) return false;
    const allowed = this.settings.ticketPrefixes;
    return allowed.length > 0 ? allowed.includes(prefix) : !NOT_TICKETS.has(prefix);
  }

  /** Splits text into plain strings and references. */
  scan(text: string): Array<string | RefMeta> {
    const out: Array<string | RefMeta> = [];
    let last = 0;
    this.regex.lastIndex = 0;
    for (let m = this.regex.exec(text); m; m = this.regex.exec(text)) {
      const ref = this.toRef(m);
      if (!ref) continue;
      if (m.index > last) out.push(text.slice(last, m.index));
      out.push(ref);
      last = m.index + m[0].length;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
  }

  private toRef(m: RegExpExecArray): RefMeta | undefined {
    const g = m.groups ?? {};
    if (g.wiki) return resolveWiki(g.wiki.slice(2, -2), this.snapshot);
    if (g.path) {
      const parts = WHOLE_PATH.exec(g.path)!;
      return { kind: "path", key: parts[1], label: g.path, line: Number(parts[2]) };
    }
    if (g.ticket) {
      // The regex is case-insensitive for the term words; tickets need capitals.
      const prefix = g.ticket.split("-")[0];
      return this.isTicket(prefix) ? { kind: "ticket", key: g.ticket, label: g.ticket } : undefined;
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

export interface Markup {
  render(text: string, snapshot: Snapshot): string;
}

export function createMarkup(settings: MarkupSettings): Markup {
  const md = markdownit({ html: false, linkify: true, breaks: false });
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

  let cached: { snapshot: Snapshot; scanner: Scanner } | undefined;
  return {
    render(text, snapshot) {
      if (cached?.snapshot !== snapshot) cached = { snapshot, scanner: new Scanner(snapshot, settings) };
      const env: Env = { scanner: cached.scanner };
      return md.render(text, env);
    },
  };
}
