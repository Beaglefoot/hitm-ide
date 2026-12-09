// Code names in a file's comments (P29): `hoverCard`, `hover_card`, `HOVER_CARD`
// and `HTTPServer` read as the words they are made of, so a term word in a code
// name gets its card and colour, and a retired one is flagged. Only in comments:
// the code itself is the language's. A retired word's Replace writes the term in
// the name's own style (`conversationPage` becomes `conversationPanel`), and the
// editor may rename the name itself with the language's own rename. A name in
// inline code is a mention and stays blanked.
// Free of VS Code and the language server library, so tests run in Node.

import { commentsOnly } from "./comments.ts";
import { findNear, nearRules, type NearHit, type NearRule } from "./nearMatch.ts";
import { looksPlural, marked, pluralize, scanLine, wordRegExp, type Place, type Rule, type Scan, type TermHit } from "./termMatch.ts";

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
      const exact = scanLine(named.rules, said.text);
      const inflected = findNear(named.near, { rest: [exact.rest], lines: [said.text] }, undefined, false);
      const back = <H extends TermHit>(h: H): H => {
        const start = name.start + said.column(h.start);
        const end = name.start + said.column(h.end);
        const word = named.words.get(key(h.entry.id, h.word)) ?? h.word;
        return { ...h, line, start, end, matched: source.slice(start, end), word, name };
      };
      const unmarked = (h: TermHit) => path === undefined || !marked({ ...h, ...name }, path, lines, m[0]);
      hits.push(...exact.hits.map(back).filter(unmarked));
      near.push(...inflected.map(back).filter(unmarked));
    }
    return out;
  });
  return { hits, near, rest: left };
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
 * Where NAME is written whole in TEXT, a file of LANGUAGE, as offsets: in its
 * comments, inline code included, and elsewhere, which is code or a string. The
 * editor renames a name at a place outside the comments, then puts the new name in
 * the comments its language's rename left alone. Nothing for a language whose
 * comments are not known.
 */
export function namePlaces(text: string, language: string, name: string): { code: number[]; comments: number[] } {
  const out = { code: [] as number[], comments: [] as number[] };
  const comments = commentsOnly(text, language);
  if (comments === undefined || !name) return out;
  const whole = new RegExp(`(?<![\\p{L}\\p{N}_$])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}_$])`, "gu");
  for (const m of text.matchAll(whole)) (comments.slice(m.index, m.index + name.length) === name ? out.comments : out.code).push(m.index);
  return out;
}
