// Code names in a file's comments (P29): `hoverCard`, `hover_card`, `HOVER_CARD`
// and `HTTPServer` read as the words they are made of, so a term word in a code
// name gets its card and colour, and a retired one is flagged. Only in comments:
// the code itself is the language's. A retired word's Replace writes the term in
// the name's own style (`conversationPage` becomes `conversationPanel`), and the
// editor may rename the name itself with the language's own rename. A name in
// inline code is a mention and stays blanked.
// The names declared in the code itself come from the language servers (P93):
// the editor asks them, and reads the names they give with the same rules here.
// Free of VS Code and the language server library, so tests run in Node.

import type { TermEntry } from "./types.ts";
import { findNear, nearRules, type NearHit, type NearRule } from "./nearMatch.ts";
import { isRetired, looksPlural, marked, pluralize, scanLine, wordRegExp, type Place, type Rule, type Scan, type TermHit } from "./termMatch.ts";

const TOKEN = /[\p{L}\p{N}_]+/gu;
/**
 * A part of a code name: a run of capitals not followed by a small letter (`HTTP`
 * in `HTTPServer`), a word with at most its first letter a capital, or digits on
 * their own; digits after letters stay with them (`utf8`). `_` parts none.
 */
const PART = /\p{Lu}+(?!\p{Ll})\p{N}*|\p{Lu}?[\p{Ll}\p{Lo}\p{Lm}]+\p{N}*|\p{N}+/gu;

/** The parts of NAME, by their columns in it; a code name has two or more. */
export function nameParts(name: string): Array<{ start: number; end: number }> {
  return [...name.matchAll(PART)].map((m) => ({ start: m.index, end: m.index + m[0].length }));
}

/** NAME as words, `hover Card`, and the column in NAME of each column in them. */
export function spoken(name: string): { text: string; column: (at: number) => number } | undefined {
  const parts = nameParts(name);
  if (parts.length < 2) return undefined;
  const starts: number[] = [];
  let text = "";
  for (const p of parts) {
    if (text) text += " ";
    starts.push(text.length);
    text += name.slice(p.start, p.end);
  }
  // A hit starts and ends at a part's edge: the space between parts is no word character.
  const column = (at: number) => {
    let k = starts.length - 1;
    while (k > 0 && starts[k] > at) k--;
    return parts[k].start + (at - starts[k]);
  };
  return { text, column };
}

/** WORD as a code name's words are compared with it: `pop-up` and `pop_up` are `pop up`; undefined when it does not start and end with a word (`C++`). */
export function wordAsSpoken(word: string): string | undefined {
  const bare = word.trim();
  if (!/^[\p{L}\p{N}_]/u.test(bare) || !/[\p{L}\p{N}_]\*?$/u.test(bare)) return undefined;
  return bare
    .split(/[^\p{L}\p{N}*]+/u)
    .filter(Boolean)
    .join(" ");
}

/** The rules code names are read with: each word as spoken, and the word it stands for. */
export interface NameRules {
  rules: Rule[];
  near: NearRule[];
  /** The entry's own word for each spoken one, keyed by entry id and spoken word in lower case. */
  words: Map<string, string>;
}

const key = (id: number, word: string) => `${id}\u0000${word.toLowerCase()}`;

/**
 * Rules for code names from the rules for prose, longest first. Two words of an
 * entry that read alike as spoken (`hover card`, `hover-card`) are one rule, the
 * term's when it is one of them, so a name is not flagged for the term itself.
 */
export function nameRules(ruleList: Rule[]): NameRules {
  const words = new Map<string, string>();
  const rules: Rule[] = [];
  for (const { word, entry } of ruleList) {
    const as = wordAsSpoken(word);
    if (!as) continue;
    const k = key(entry.id, as);
    const had = words.get(k);
    if (had === undefined) rules.push({ word: as, regex: wordRegExp(as), entry });
    if (had === undefined || word.toLowerCase() === entry.term.toLowerCase()) words.set(k, word);
  }
  rules.sort((a, b) => b.word.length - a.word.length);
  return { rules, near: nearRules(rules), words };
}

/** What reading the code names of a document finds, and its prose with every code name blanked. */
export interface NameScan {
  hits: TermHit[];
  near: NearHit[];
  rest: string[];
}

/** The words of the entries in a code name read as words, SAID: exact ones, then inflections, never typos. */
function wordsIn(named: NameRules, said: string): { exact: TermHit[]; inflected: NearHit[] } {
  const exact = scanLine(named.rules, said);
  return { exact: exact.hits, inflected: findNear(named.near, { rest: [exact.rest], lines: [said] }, undefined, false) };
}

/**
 * The words of the entries in the code names of a scan's REST, the prose that its
 * words left, line by line: exact ones, and inflections (`hoverCards`), never
 * typos, which would guess at a name someone chose. Each hit carries the whole
 * name it is in, which is what "not this idea here" marks, as `terms rm -w NAME`
 * does; given the file's PATH, marked names are left out. The rest comes back
 * with every code name blanked, so near matches in prose are not looked for in one.
 */
export function findInNames(named: NameRules, { lines, rest }: Pick<Scan, "lines" | "rest">, path?: string): NameScan {
  // ADR 20261209-110848: a code name is matched as its words, exact or inflected, never as a typo.
  const hits: TermHit[] = [];
  const near: NearHit[] = [];
  const left = rest.map((source, line) => {
    let out = source;
    for (const m of source.matchAll(TOKEN)) {
      // ADR 20261208-160122: a name in inline code was blanked with it, a mention, not a use.
      const said = spoken(m[0]);
      if (!said) continue;
      const name: Place = { line, start: m.index, end: m.index + m[0].length };
      out = out.slice(0, name.start) + " ".repeat(m[0].length) + out.slice(name.end);
      const { exact, inflected } = wordsIn(named, said.text);
      const back = <H extends TermHit>(h: H): H => {
        const start = name.start + said.column(h.start);
        const end = name.start + said.column(h.end);
        const word = named.words.get(key(h.entry.id, h.word)) ?? h.word;
        return { ...h, line, start, end, matched: source.slice(start, end), word, name };
      };
      const unmarked = (h: TermHit) => path === undefined || !marked({ ...h, ...name }, path, lines, m[0]);
      hits.push(...exact.map(back).filter(unmarked));
      near.push(...inflected.map(back).filter(unmarked));
    }
    return out;
  });
  return { hits, near, rest: left };
}

/**
 * NAME, a declared code name, with the part that holds TERM (a word of NAMED's
 * entries, exact or inflected) written as TO in the name's style, as a rename of
 * the term renames it (P28); undefined when NAME does not hold TERM.
 */
export function renamedName(named: NameRules, name: string, term: string, to: string): string | undefined {
  for (const m of name.matchAll(TOKEN)) {
    const said = spoken(m[0]);
    const { exact, inflected } = wordsIn(named, said?.text ?? m[0]);
    const hit = [...exact, ...inflected].find((h) => (named.words.get(key(h.entry.id, h.word)) ?? h.word).toLowerCase() === term.toLowerCase());
    if (!hit) continue;
    const column = said ? said.column : (at: number) => at;
    return renamed(name, m.index + column(hit.start), m.index + column(hit.end), to);
  }
  return undefined;
}

/**
 * NAME with its parts from START to END (columns in it) written as TERM, in the
 * name's style: words joined by `_` in a name that has them, upper case when the
 * replaced parts are; else camel case, a capital first when the replaced part
 * starts with one. Plural when the replaced parts read as one and TERM does not:
 * `popUps` becomes `hoverCards`.
 */
export function renamed(name: string, start: number, end: number, term: string): string {
  // ADR 20261209-110848: Replace writes the term in the name's own style.
  const matched = name.slice(start, end);
  const words = (looksPlural(matched) && !looksPlural(term) ? pluralize(term) : term).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  let out: string;
  if (/[\p{L}\p{N}]_[\p{L}\p{N}]/u.test(name)) {
    const upper = matched === matched.toUpperCase() && matched !== matched.toLowerCase();
    out = words.map((w) => (upper ? w.toUpperCase() : w.toLowerCase())).join("_");
  } else {
    const capital = matched[0] !== matched[0]?.toLowerCase();
    out = words.map((w, i) => (i === 0 && !capital ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase())).join("");
  }
  return name.slice(0, start) + out + name.slice(end);
}

/**
 * Where NAME is written whole in TEXT as offsets: in its COMMENTS (TEXT with all
 * but its comments blanked, as `terms comments` gives it), inline code included,
 * and elsewhere, which is code or a string. The editor renames a name at a place
 * outside the comments, then puts the new name in the comments its language's
 * rename left alone. Nothing for a file whose comments are not known.
 */
export function namePlaces(text: string, comments: string | undefined, name: string): { code: number[]; comments: number[] } {
  const out = { code: [] as number[], comments: [] as number[] };
  if (comments === undefined || !name) return out;
  const whole = new RegExp(`(?<![\\p{L}\\p{N}_$])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}_$])`, "gu");
  for (const m of text.matchAll(whole)) (comments.slice(m.index, m.index + name.length) === name ? out.comments : out.code).push(m.index);
  return out;
}

/**
 * A declaration in the code whose name holds a word of an entry (P93), as a
 * language server lists it among its workspace symbols. Only VS Code's client can
 * ask for them, and the answer depends on what each server has loaded, so they are
 * listed apart, never counted with the places `terms where` gives.
 */
export interface CodeName {
  name: string;
  /** The entry's word the name holds, as the entry writes it; a retired one when the entry retired it. */
  word: string;
  /** What the language calls it: class, function, variable… */
  kind: string;
  /** The file, absolute, and the declaration's place in it, 0-based. */
  path: string;
  line: number;
  character: number;
}

/** The colour a card draws a code name in: an open entry's word, the entry's retired word, or the term. */
export function nameKind(entry: TermEntry, name: Pick<CodeName, "word">): "term" | "retired" | "open" {
  return entry.status === "open" ? "open" : isRetired(entry, name.word) ? "retired" : "term";
}

/** How many code names a card lists before "and N more". */
export const CODE_NAMES_SHOWN = 5;

/** The code names a card lists, and how many it leaves to Find references. */
export function shownCodeNames(names: CodeName[] | undefined): { shown: CodeName[]; more: number } {
  const all = names ?? [];
  return { shown: all.slice(0, CODE_NAMES_SHOWN), more: Math.max(0, all.length - CODE_NAMES_SHOWN) };
}

/** "and 3 more" after the names a card lists; empty when it lists them all. */
export function moreText(more: number): string {
  return more ? `and ${more} more` : "";
}

/**
 * What to ask the language servers' workspace symbols for, to find names that
 * hold WORDS: each word run together (`hovercard`, which a camel-case name holds
 * in any case) and joined by `_` (`hover_card`). A server matches loosely; the
 * names it gives are read again with codeNameHit.
 */
export function symbolQueries(words: string[]): string[] {
  const out = new Set<string>();
  for (const word of words) {
    const parts = wordAsSpoken(word.replace(/\*/g, ""))?.toLowerCase().split(" ");
    if (!parts?.length) continue;
    out.add(parts.join(""));
    if (parts.length > 1) out.add(parts.join("_"));
  }
  return [...out];
}

/**
 * The word of NAMED's entries that a symbol's NAME holds, read as the words it is
 * made of, as in a comment; a name of one word (`Diagram`) too, which a comment
 * reads as prose. A qualified name (`Panel.hoverCard`) is read a name at a time.
 * An exact word before an inflection; undefined when it holds none.
 */
export function codeNameHit(named: NameRules, name: string): TermHit | undefined {
  // ADR 20261209-110848: a code name is matched as its words, exact or inflected, never as a typo.
  let inflected: TermHit | undefined;
  for (const m of name.matchAll(TOKEN)) {
    const said = spoken(m[0])?.text ?? m[0];
    const found = wordsIn(named, said);
    const hit = found.exact[0] ?? found.inflected[0];
    if (!hit) continue;
    const word = named.words.get(key(hit.entry.id, hit.word)) ?? hit.word;
    if (found.exact[0]) return { ...hit, word };
    inflected ??= { ...hit, word };
  }
  return inflected;
}

/**
 * A code name as its language's rename takes it: a language may list a function
 * with its parentheses (`renderHoverCards()`) or a name with its owner
 * (`Panel.hoverCard`), and the rename, at the name, takes the name alone.
 */
export function bareName(name: string): string {
  return name.replace(/\s*\(.*$/s, "").split(".").pop() ?? "";
}

/** Whether TEXT can be a code name, as a rename's new name must be. */
export function isName(text: string): boolean {
  return /^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(text);
}
