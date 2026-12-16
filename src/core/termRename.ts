// Renaming a term (P28): what each place of the term becomes. The terms server
// finds the places, as find references does, and writes the new term at each in
// the text's own case and number; a code name in a comment in the name's own
// style; a diagram's [[term]] label in a ```mermaid fence, which prose reading
// skips, as its label. VS Code's client adds the code names in the code, renamed
// by each language's own rename, and shows them all in one Refactor Preview; once
// it is applied, `terms rename` makes the new term the entry's, the old one retired.
// The files and folders whose names hold the term are renamed too, in the name's
// style (P97), and the paths to them written in Markdown links and inline code are
// rewritten; the client adds their imports by each language's own rename, and the
// quoted import paths to a file that moves to a renamed folder are written here, as
// no language renames those. ADRs are left as they are, their names and their text.
// The article before a place becomes `a` or `an` to suit the new term (P98), in the
// same edit as the place, so the two are ticked together.
// Free of VS Code and the language server library, so tests run in Node.

import { posix } from "node:path";
import { renamed, renamedName, type NameRules } from "./codeNames.ts";
import { DECISIONS_DIR } from "./documents.ts";
import { WIKI_IN_DIAGRAM } from "./diagram.ts";
import { looksPlural, pluralize, type Place, type TermHit } from "./termMatch.ts";
import type { TermEntry } from "./types.ts";

/**
 * Where a place goes in the Refactor Preview: with the term as written, in its
 * case and number; an inflection the rename cannot write (`наборы фич`), to check
 * by hand; a diagram's label.
 */
export type RenameGroup = "places" | "inflections" | "diagrams" | "paths" | "imports";

/** One place to write: where, what, and its group in the preview. */
export interface RenameEdit extends Place {
  text: string;
  group: RenameGroup;
  /**
   * Where the edit starts when it takes in the article before the place (P98), on
   * the place's line or the one before; TEXT then holds the article too. LINE,
   * START and END stay the place's own.
   */
  from?: { line: number; start: number };
}

/** Each group's heading in the Refactor Preview. */
export function groupLabel(group: RenameGroup, term: string): string {
  if (group === "inflections") return `Other forms of "${term}": tick the ones to change`;
  if (group === "diagrams") return "Diagram labels";
  if (group === "paths") return "Paths to renamed files, in Markdown";
  if (group === "imports") return IMPORTS_LABEL;
  return `Places of "${term}"`;
}

/**
 * What a rename writes for MATCHED, a place of TERM, when TERM becomes TO: in
 * capitals when MATCHED is and TERM is not; with a capital first when MATCHED has
 * one and neither TERM nor TO does; plural when MATCHED reads as a plural and TERM
 * does not. `terms` writes ideas and marks the same (its renamed_word).
 */
export function renamedWord(matched: string, term: string, to: string): string {
  const word = looksPlural(matched) && !looksPlural(term) ? pluralize(to) : to;
  if (matched === matched.toUpperCase() && matched !== matched.toLowerCase() && term !== term.toUpperCase()) return word.toUpperCase();
  const capital = (s: string) => s[0] !== undefined && s[0] !== s[0].toLowerCase();
  if (capital(matched) && !capital(term) && !capital(word)) return word[0].toUpperCase() + word.slice(1);
  return word;
}

/** Whether MATCHED is TERM in another case or number only, which renamedWord writes rightly. */
export function plainForm(matched: string, term: string): boolean {
  const said = matched.replace(/\s+/g, " ").toLowerCase();
  const t = term.toLowerCase();
  return said === t || said === pluralize(t);
}

/**
 * The edits that rename ENTRY's term to TO in a file whose LINES hold HITS (its
 * places, as find references lists them). Only the term and its inflections: a
 * retired word keeps its diagnostic, whose Replace then writes the new term. A
 * code name in a comment is written whole, in its style, once.
 */
export function renameEdits(lines: string[], hits: TermHit[], entry: TermEntry, to: string): RenameEdit[] {
  const term = entry.term.toLowerCase();
  const names = new Set<string>();
  const out: RenameEdit[] = [];
  for (const h of hits) {
    if (h.entry.id !== entry.id || h.word.toLowerCase() !== term) continue;
    if (h.name) {
      const key = `${h.name.line}:${h.name.start}`;
      if (names.has(key)) continue;
      names.add(key);
      const name = (lines[h.name.line] ?? "").slice(h.name.start, h.name.end);
      const edit: RenameEdit = { ...h.name, text: renamed(name, h.start - h.name.start, h.end - h.name.start, to), group: "places" };
      // The article is the name's only when the name starts with the term: `a hoverCard`, not `a myHoverCard`.
      out.push(h.start === h.name.start && !looksPlural(name) ? withArticle(lines, edit, to, name) : edit);
      continue;
    }
    const plain = plainForm(h.matched, entry.term);
    const edit: RenameEdit = { line: h.line, start: h.start, end: h.end, text: renamedWord(h.matched, entry.term, to), group: plain ? "places" : "inflections" };
    out.push(plain && !looksPlural(h.matched) ? withArticle(lines, edit, to, h.matched) : edit);
  }
  return out;
}

/**
 * Whether TEXT takes `an` rather than `a` (P98): by its first letter, but by sound
 * where English spelling says otherwise (`an hour`, `a user`, `a one`, `a
 * European`), and a word in capitals is read by its letters' names (`an MCP
 * server`, `a URL`); a number that starts with 8 is `an`.
 */
export function takesAn(text: string): boolean {
  // ADR 20261216-174711: `a` or `an` by the new term's sound, its capitals read as letters.
  const word = /^[^\p{L}\p{N}]*([\p{L}\p{N}]+)/u.exec(text)?.[1] ?? "";
  if (!word) return false;
  if (/^\p{N}/u.test(word)) return word.startsWith("8") || /^1[18]$/.test(word);
  if (word === word.toUpperCase() && word !== word.toLowerCase()) return "AEFHILMNORSX".includes(word[0]);
  const w = word.toLowerCase();
  if (/^(hour|honest|honou?r|heir)/.test(w)) return true;
  if (/^(one|once)(?!\p{L})/u.test(w) || /^(eu|ewe)/.test(w)) return false;
  // A `u` said "you": a consonant and a vowel after it (`user`, `unit`, `utility`),
  // but not the prefix `un` before a vowel (`unused`), nor `up` (`upon`); `uni` is
  // "you" (`unique`) unless it is `un` before `im` or `in` (`unimplemented`).
  if (/^uni(?![mn])/.test(w)) return false;
  if (/^u(?!n|p)[b-df-hj-np-tv-z][aeiouy]/.test(w)) return false;
  return /^[aeiou]/.test(w);
}

/** A line's lead: a comment's or a quote's marker, if any, and the spaces around it. */
const LEAD = /^\s*(\/\/+!?|\/?\*+|#+|--|;+|%+|>+)?\s*/;
/** `a` or `an` ending TEXT, after a space or the line's lead, then the spaces before the place. */
const ARTICLE_END = /(?:^|[^\p{L}\p{N}_`'’\-/.])(an?)([ \t]*)$/iu;

/** A lead's marker, with a block comment's opening line counted as its other lines (`/**`, ` *`). */
const markerOf = (line: string) => (LEAD.exec(line)?.[1] ?? "").replace(/^\/(?=\*)/, "").replace(/^\*+/, "*");

/**
 * EDIT taking in the article before its place when the new term TO needs the
 * other one (P98): `a hover card` becomes `an info card`. The article is the word
 * just before the place, on its line or ending the line before when both lines
 * have the same lead (prose, or the same comment or quote); its case follows what
 * was written, with MATCHED, the place as written (`A HOVER CARD` becomes `AN INFO
 * CARD`).
 */
function withArticle(lines: string[], edit: RenameEdit, to: string, matched: string): RenameEdit {
  // ADR 20261216-174711: the article just before the place, or ending the line before, goes into the place's own edit.
  const line = lines[edit.line] ?? "";
  const before = line.slice(0, edit.start);
  let at: { line: number; start: number; article: string } | undefined;
  const here = ARTICLE_END.exec(before);
  if (here?.[2]) at = { line: edit.line, start: edit.start - here[1].length - here[2].length, article: here[1] };
  else if (!here && edit.line > 0 && LEAD.exec(before)?.[0] === before) {
    const prev = lines[edit.line - 1] ?? "";
    const m = ARTICLE_END.exec(prev);
    const start = m ? m.index + m[0].length - m[1].length - m[2].length : 0;
    if (m && LEAD.exec(prev)![0].length <= start && markerOf(prev) === markerOf(line)) at = { line: edit.line - 1, start, article: m[1] };
  }
  if (!at) return edit;
  const an = takesAn(to);
  if ((at.article.length === 2) === an) return edit;
  const capitals = at.article.length === 2 ? at.article === "AN" : at.article === "A" && matched === matched.toUpperCase() && matched !== matched.toLowerCase();
  const article = capitals ? (an ? "AN" : "A") : at.article[0] === "A" ? (an ? "An" : "A") : an ? "an" : "a";
  const gap = at.line === edit.line ? before.slice(at.start + at.article.length) : `${(lines[at.line] ?? "").slice(at.start + at.article.length)}\n${before}`;
  return { ...edit, from: { line: at.line, start: at.start }, text: article + gap + edit.text };
}

const FENCE = /^[ \t]{0,3}(`{3,}|~{3,})(.*)$/;

/**
 * The labels in TEXT's ```mermaid fences that cite TERM as [[term]], rewritten to
 * TO: prose reading skips fences, so a diagram's boxes are found here.
 */
export function diagramEdits(text: string, term: string, to: string): RenameEdit[] {
  const out: RenameEdit[] = [];
  const want = term.replace(/\s+/g, " ").toLowerCase();
  let fence = "";
  let mermaid = false;
  text.split(/\r\n|\r|\n/).forEach((line, n) => {
    const m = FENCE.exec(line);
    if (!fence) {
      if (m) {
        fence = m[1];
        mermaid = m[2].trim().split(/\s+/)[0] === "mermaid";
      }
      return;
    }
    if (m && m[1][0] === fence[0] && m[1].length >= fence.length && !m[2].trim()) {
      fence = "";
      return;
    }
    if (!mermaid) return;
    for (const w of line.matchAll(WIKI_IN_DIAGRAM)) {
      const label = w[1];
      if (label.replace(/\s+/g, " ").trim().toLowerCase() !== want) continue;
      const start = w.index + 2;
      out.push({ line: n, start, end: start + label.length, text: renamedWord(label.trim(), term, to), group: "diagrams" });
    }
  });
  return out;
}

/** Why TO cannot be ENTRY's new term among ENTRIES; undefined when it can. */
export function renameProblem(entries: TermEntry[], entry: TermEntry, to: string): string | undefined {
  const name = to.replace(/\s+/g, " ").trim();
  if (entry.status !== "settled") return `T${entry.id} is open: settle it before renaming it.`;
  if (!name) return "The new term is empty.";
  if (name === entry.term) return `"${name}" is already the term of T${entry.id}.`;
  const other = entries.find((e) => e.id !== entry.id && e.words.some((w) => w.toLowerCase() === name.toLowerCase()));
  if (other) return `"${name}" is a word of T${other.id} (${other.status}).`;
  return undefined;
}

/** The Refactor Preview's group for the files and folders a rename moves (P97). */
export function filesLabel(term: string): string {
  return `Files and folders named after "${term}"`;
}

/** The Refactor Preview's group for the imports each language's own rename updates. */
export const IMPORTS_LABEL = "Imports of renamed files, by the language's own rename";

/** Whether PATH, relative to the project with `/`, is an ADR's file. */
export function isDecisionFile(path: string): boolean {
  // ADR 20261216-172618: a term rename leaves an ADR's name and text, as an ADR is never rewritten.
  return path.replace(/\\/g, "/").startsWith(DECISIONS_DIR);
}

/**
 * NAME, a file's or a folder's, with the parts that hold TERM (a word of NAMED's
 * entries, exact or inflected) written as TO in the name's style, as a code name
 * is: `hoverCard.ts` becomes `infoCard.ts`, `hover_cards.py` `info_cards.py`,
 * `hover-card.md` `info-card.md`. Each part between dots is read, a file's last
 * (its extension) aside; undefined when none holds TERM.
 */
export function renamedFileName(named: NameRules, name: string, term: string, to: string, folder: boolean): string | undefined {
  const lead = name.startsWith(".") ? "." : "";
  const pieces = name.slice(lead.length).split(".");
  const read = folder || pieces.length === 1 ? pieces.length : pieces.length - 1;
  let changed = false;
  for (let i = 0; i < read; i++) {
    // A name in kebab case is read, and written, as one with `_`.
    const kebab = /[\p{L}\p{N}]-[\p{L}\p{N}]/u.test(pieces[i]) && !pieces[i].includes("_");
    const asName = kebab ? pieces[i].replace(/-/g, "_") : pieces[i];
    const out = renamedName(named, asName, term, to);
    if (!out || out === asName) continue;
    pieces[i] = kebab ? out.replace(/_/g, "-") : out;
    changed = true;
  }
  const out = lead + pieces.join(".");
  return changed && out && !/[\\/]/.test(out) ? out : undefined;
}

/**
 * A file a rename moves, by paths relative to the project with `/`, to where it
 * ends up; or a folder whose name holds the term (`folder`), to its new name. Only
 * files are moved: a folder's files are each moved to the renamed folder, so no
 * edit names a file under a folder an earlier edit moved, and the emptied folder
 * is removed after.
 */
export interface FileMove {
  from: string;
  to: string;
  folder: boolean;
}

/** A file or folder left with its name, FROM, as the name it would get, TO, is taken. */
export interface Taken {
  from: string;
  to: string;
}

/**
 * The moves of the files among PATHS (the project's files, relative to it) whose
 * names or folders' names hold TERM, renamed to hold TO, by file; then the
 * folders renamed, the deepest first. A file or folder whose new name another
 * has already, or gets first, is TAKEN, with that name, and not renamed. ADRs
 * are left as they are.
 */
export function fileMoves(paths: string[], named: NameRules, term: string, to: string): { moves: FileMove[]; taken: Taken[] } {
  // ADR 20261216-172554: each file moves straight to its final path, a renamed folder's too.
  const known = knownPaths(paths);
  const lower = new Set([...known].map((p) => p.toLowerCase()));
  // Each file's or folder's new name, by its path.
  const names = new Map<string, string>();
  const taken: Taken[] = [];
  const files: FileMove[] = [];
  for (const path of paths) {
    if (isDecisionFile(path)) continue;
    const segs = path.split("/");
    segs.forEach((seg, i) => {
      const from = segs.slice(0, i + 1).join("/");
      if (names.has(from) || taken.some((t) => t.from === from)) return;
      const name = renamedFileName(named, seg, term, to, i < segs.length - 1);
      if (!name) return;
      const target = [...segs.slice(0, i), name].join("/");
      // A case-insensitive file system takes `Hover.ts` and `hover.ts` for one file.
      if (lower.has(target.toLowerCase()) && target.toLowerCase() !== from.toLowerCase()) {
        taken.push({ from, to: target });
        return;
      }
      lower.add(target.toLowerCase());
      names.set(from, name);
    });
    const moved = segs.map((seg, i) => names.get(segs.slice(0, i + 1).join("/")) ?? seg).join("/");
    if (moved !== path) files.push({ from: path, to: moved, folder: false });
  }
  const folders: FileMove[] = [];
  for (const [from, name] of names) {
    if (!known.has(from) || paths.includes(from)) continue;
    folders.push({ from, to: [...from.split("/").slice(0, -1), name].join("/"), folder: true });
  }
  const depth = (m: FileMove) => m.from.split("/").length;
  files.sort((a, b) => a.from.localeCompare(b.from));
  folders.sort((a, b) => depth(b) - depth(a) || a.from.localeCompare(b.from));
  return { moves: [...files, ...folders], taken };
}

/** PATHS and every folder they are in. */
export function knownPaths(paths: string[]): Set<string> {
  const out = new Set<string>();
  for (const p of paths) {
    const segs = p.split("/");
    for (let i = 1; i <= segs.length; i++) out.add(segs.slice(0, i).join("/"));
  }
  return out;
}

/** Where PATH, a file or a folder, is once MOVES are made; undefined when it stays. */
export function movedPath(path: string, moves: FileMove[]): string | undefined {
  const file = moves.find((m) => !m.folder && m.from === path);
  if (file) return file.to;
  const segs = path.split("/");
  const out = [...segs];
  let changed = false;
  for (const m of moves) {
    if (!m.folder) continue;
    const from = m.from.split("/");
    if (from.length > segs.length || from.some((s, i) => s !== segs[i])) continue;
    out[from.length - 1] = m.to.split("/")[from.length - 1];
    changed = true;
  }
  return changed ? out.join("/") : undefined;
}

/** The characters around a file name in a comment or prose: not spaces, quotes or brackets. */
const NAME_CHAR = /[^\s"'`()<>[\]{},;|&=]/;

/**
 * Whether EDIT, a place on LINE, is in a word that names a project file or folder
 * (`hoverCards.ts`, `src/hover-card/`) that keeps its name, unmoved or because its
 * new name is taken: renaming it there would name a file that does not exist.
 * KNOWN holds the project's files and folders.
 */
export function namesKeptFile(line: string, edit: RenameEdit, known: Set<string>, moves: FileMove[]): boolean {
  let start = edit.start;
  let end = edit.end;
  while (start > 0 && NAME_CHAR.test(line[start - 1])) start--;
  while (end < line.length && NAME_CHAR.test(line[end])) end++;
  const word = line
    .slice(start, end)
    .replace(/(?::\d+(?::\d+)?|#L\d+)$/, "")
    .replace(/[.:]+$/, "")
    .replace(/^\.?\/+/, "")
    .replace(/\/$/, "");
  if (!/\/|\.[\p{L}\p{N}]+$/u.test(word)) return false;
  const named = [...known].filter((k) => k === word || k.endsWith(`/${word}`));
  return named.length > 0 && named.every((k) => movedPath(k, moves) === undefined);
}

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/**
 * WRITTEN, a path that resolves to RESOLVED, written again to name MOVED: the
 * parts it names from its end (not `.` or `..`) are replaced, in their own
 * encoding, so a relative path stays relative. Undefined when nothing changes.
 */
function rewrittenPath(written: string, resolved: string, moved: string): string | undefined {
  const trail = written.endsWith("/") ? "/" : "";
  const w = (trail ? written.slice(0, -1) : written).split("/");
  const o = resolved.split("/");
  const n = moved.split("/");
  let k = o.length - 1;
  for (let i = w.length - 1; i >= 0 && k >= 0; i--, k--) {
    if (w[i] === "" || w[i] === "." || w[i] === "..") break;
    if (decode(w[i]) !== o[k]) return undefined;
    if (o[k] !== n[k]) w[i] = w[i] === o[k] ? n[k] : encodeURIComponent(n[k]);
  }
  const out = w.join("/") + trail;
  return out === written ? undefined : out;
}

/**
 * The project file or folder WRITTEN names, from the Markdown file DOC (both
 * relative to the project): a path from the project's root when it starts with
 * `/`, else from DOC's folder; in inline code, from the root first. Only one
 * KNOWN has.
 */
function resolvePath(written: string, doc: string, known: Set<string>, kind: PathKind): string | undefined {
  const path = decode(written).replace(/\/$/, "");
  if (!path || /^[a-z][a-z0-9+.-]*:/i.test(path)) return undefined;
  const relative = posix.join(posix.dirname(doc), path);
  const tries = path.startsWith("/") ? [path.slice(1)] : kind === "fence" ? [path] : kind === "code" ? [path, relative] : [relative];
  return tries.map((p) => posix.normalize(p)).find((p) => !p.startsWith("..") && known.has(p));
}

/** Where a path is written in Markdown: a link's target, inline code, or a word in a code fence. */
type PathKind = "link" | "code" | "fence";

const LINK = /\]\(\s*(<[^>\n]*>|[^)\s]+)/dg;
const DEFINITION = /^ {0,3}\[[^\]]+\]:\s*(<[^>\n]*>|\S+)/d;
const CODE_SPAN = /(?<!`)(`+)(?!`)(.+?)(?<!`)\1(?!`)/dg;
/** A path in inline code: with a `/` or an extension, maybe a line after it (`src/a.ts:12`). */
const CODE_PATH = /^\s*([^\s`:#]*(?:\/|\.[\p{L}\p{N}]+)[^\s`:#]*?)(?::\d+(?::\d+)?|#L\d+)?\s*$/du;
/** A whole word in a code fence: between spaces, quotes, brackets or shell operators. */
const FENCE_WORD = /(?<![^\s"'`()<>[\]{},;|&=])[^\s"'`()<>[\]{},;|&=]+/g;

/**
 * The edits that write, in the Markdown TEXT of the file DOC, the new path of
 * each file or folder MOVES renames where a link points to it or inline code
 * names it as a path: in its own form, relative or from the root, with its
 * anchor or line kept. In a code fence, a whole word that names one from the
 * project's root (`cat src/hoverCard.ts`). KNOWN holds the project's files and
 * folders, so only paths to them change. None in an ADR.
 */
export function pathEdits(text: string, doc: string, known: Set<string>, moves: FileMove[]): RenameEdit[] {
  const out: RenameEdit[] = [];
  if (!moves.length || isDecisionFile(doc)) return out;
  let fence = "";
  text.split(/\r\n|\r|\n/).forEach((line, n) => {
    const taken: Array<[number, number]> = [];
    const spans: Array<[number, number]> = [];
    const write = (start: number, written: string, kind: PathKind) => {
      const end = start + written.length;
      if (taken.some(([s, e]) => s < end && start < e)) return;
      // A link written inside inline code is code, not a link.
      if (kind === "link" && spans.some(([s, e]) => s <= start && end <= e)) return;
      const resolved = resolvePath(written, doc, known, kind);
      const moved = resolved && movedPath(resolved, moves);
      const text = moved && rewrittenPath(written, resolved, moved);
      if (!text) return;
      taken.push([start, end]);
      out.push({ line: n, start, end, text, group: "paths" });
    };
    const f = FENCE.exec(line);
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !f[2].trim()) fence = "";
      else {
        // ADR 20261216-172609: a whole word in a fence that names a moved file from the project's root.
        for (const m of line.matchAll(FENCE_WORD)) {
          const p = CODE_PATH.exec(m[0]);
          if (p) write(m.index + p.indices![1]![0], p[1], "fence");
        }
      }
      return;
    }
    if (f) {
      fence = f[1];
      return;
    }
    // A link's target, its anchor or query aside.
    const target = (at: number, raw: string) => {
      const inner = raw.startsWith("<") ? raw.slice(1, -1) : raw;
      write(at + (raw.startsWith("<") ? 1 : 0), inner.split(/[?#]/)[0], "link");
    };
    for (const m of line.matchAll(CODE_SPAN)) {
      spans.push(m.indices![0] as [number, number]);
      const p = CODE_PATH.exec(m[2]);
      if (p) write(m.indices![2]![0] + p.indices![1]![0], p[1], "code");
    }
    for (const m of line.matchAll(LINK)) target(m.indices![1]![0], m[1]);
    const d = DEFINITION.exec(line);
    if (d) target(d.indices![1]![0], d[1]);
  });
  return out.sort((a, b) => a.line - b.line || a.start - b.start);
}

/** A file's name or path without its last extension; a dot that starts a name or is in a folder's is none. */
export function stemOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > name.lastIndexOf("/") + 1 ? name.slice(0, dot) : name;
}

const QUOTED = /(["'`])(\.{1,2}\/[^"'`\n]*)\1/g;

/**
 * The edits that write, in the code TEXT of the file FILE, the new path of each
 * file MOVES takes to a renamed folder, where a quoted relative path names it
 * (`"./hover-card/index"`, `'../hover-card/hover-card-text.ts'`), or names a
 * renamed folder itself: no language renames those, as its rename keeps a file in
 * its folder. Each part is written as the move renames it, the extension as it
 * was written (none, `.js` for a `.ts` file); a folder's rename keeps every path
 * as deep, so a relative path stays right from FILE's new place too. A file that
 * stays in its folder is left to its language's own rename. KNOWN holds the
 * project's files and folders.
 */
export function importPathEdits(text: string, file: string, known: Set<string>, moves: FileMove[]): RenameEdit[] {
  // ADR 20261216-172602: no language renames an import into a renamed folder, so HITM writes it.
  const out: RenameEdit[] = [];
  if (!moves.some((m) => m.folder)) return out;
  const stems = new Map<string, string[]>();
  for (const k of known) stems.set(stemOf(k), [...(stems.get(stemOf(k)) ?? []), k]);
  text.split(/\r\n|\r|\n/).forEach((line, n) => {
    for (const m of line.matchAll(QUOTED)) {
      const spec = m[2];
      const written = posix.normalize(posix.join(posix.dirname(file), spec)).replace(/\/$/, "");
      if (written.startsWith("..")) continue;
      // The file or folder it names: as written, or written without its extension or with another (`.js` for `.ts`).
      const target = known.has(written) ? written : [...(stems.get(written) ?? []), ...(stems.get(stemOf(written)) ?? [])][0];
      if (!target) continue;
      const moved = movedPath(target, moves);
      if (!moved) continue;
      const isFile = !moves.some((f) => f.folder && f.from === target) && moves.some((f) => !f.folder && f.from === target);
      if (isFile && posix.dirname(moved) === posix.dirname(target)) continue;
      // The new path in the form written: the last part's ending after the old name's stem is kept.
      let newWritten = moved;
      if (isFile && written !== target) {
        const ending = posix.basename(written).slice(posix.basename(stemOf(target)).length);
        newWritten = posix.join(posix.dirname(moved), posix.basename(stemOf(moved)) + ending);
      }
      const text = rewrittenPath(spec, written, newWritten);
      if (text) out.push({ line: n, start: m.index + 1, end: m.index + 1 + spec.length, text, group: "imports" });
    }
  });
  return out;
}
