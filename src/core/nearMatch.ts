// Near matches of term words (P80): an inflection (`hover summaries` for the
// retired `hover summary`, "наборы фич") found with a stemmer for English and
// Russian, or a typo (`diagarm` for `diagram`) found by edit distance. They are
// hints, less sure than an exact match: shown in documents and in the user's
// messages, never in Claude's replies. An inflection of a term or an open entry's
// word is how the word is used, so it gets the word's card and colour (P82), as the
// `terms` tool counts it in its index with the same stemmers. Free of VS Code and the language server
// library, so the panel can use the same matcher for the user's messages (P25).

import { stemmer as english } from "@orama/stemmers/english";
import { stemmer as russian } from "@orama/stemmers/russian";
import { isRetired, marked, oneLine, replacement, type Rule, type Scan, type TermHit } from "./termMatch.ts";
import type { TermEntry } from "./types.ts";

/** A near match: how the text differs from the entry's word. */
export interface NearHit extends TermHit {
  kind: "inflection" | "typo";
  /** For a typo, the token that is misspelt and how the word spells it. */
  typo?: { start: number; end: number; part: string };
}

/** A word-character run of an entry's word, compared token by token with the text. */
interface Part {
  /** Lower case, without a trailing `*`. */
  text: string;
  stem: string;
  /** `набор*`: any ending, so the part matches only as `terms` does. */
  star: boolean;
  letters: number;
}

/** An entry's word split into parts, with what stands between them: `pop-up` is `pop`, `-`, `up`. */
export interface NearRule {
  word: string;
  entry: TermEntry;
  parts: Part[];
  /** What stands between part i and i+1: " " for any run of spaces, else the exact text. */
  seps: string[];
}

const TOKEN = /[\p{L}\p{N}_]+/gu;
const LETTER = /\p{L}/gu;
const CYRILLIC = /^[\p{Script=Cyrillic}\d_]+$/u;
const LATIN = /^[\p{Script=Latin}\d_]+$/u;
/** Edit distance finds typos only in words this long, so short words do not match each other. */
const TYPO_MIN_LETTERS = 5;
/** Words this long may have two typos; shorter ones one. */
const TWO_TYPOS_LETTERS = 9;

const stems = new Map<string, string>();

/** WORD's stem, for a lower-case word: English for Latin letters, Russian for Cyrillic, else the word. */
export function stem(word: string): string {
  let out = stems.get(word);
  if (out === undefined) {
    out = CYRILLIC.test(word) ? russian(word) : LATIN.test(word) ? english(word) : word;
    if (stems.size > 50_000) stems.clear();
    stems.set(word, out);
  }
  return out;
}

function letters(word: string): number {
  return word.match(LETTER)?.length ?? 0;
}

/**
 * The edit distance between A and B counting a swap of two letters as one edit,
 * or LIMIT + 1 once it is more than LIMIT.
 */
export function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let before = new Array<number>(b.length + 1).fill(0);
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = new Array<number>(b.length + 1);
    row[0] = i;
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
      least = Math.min(least, row[j]);
    }
    if (least > limit) return limit + 1;
    before = prev;
    prev = row;
  }
  return Math.min(prev[b.length], limit + 1);
}

/**
 * Rules for near matches, from the rules for exact ones and in their order, longest
 * word first. A word with text before its first part or after its last (`C++`) has
 * none: the parts would not say where it ends.
 */
export function nearRules(ruleList: Rule[]): NearRule[] {
  const out: NearRule[] = [];
  for (const { word, entry } of ruleList) {
    const bare = word.trim();
    const tokens = [...bare.matchAll(TOKEN)];
    if (!tokens.length) continue;
    const last = tokens[tokens.length - 1];
    const tail = bare.slice(last.index + last[0].length);
    if (tokens[0].index !== 0 || (tail !== "" && tail !== "*")) continue;
    const parts: Part[] = [];
    const seps: string[] = [];
    let ok = true;
    tokens.forEach((t, i) => {
      const after = bare.slice(t.index + t[0].length, i + 1 < tokens.length ? tokens[i + 1].index : bare.length);
      const star = after.startsWith("*");
      const text = t[0].toLowerCase();
      parts.push({ text, stem: stem(text), star, letters: letters(text) });
      if (i + 1 < tokens.length) {
        const sep = star ? after.slice(1) : after;
        // A `*` inside a part (`a*b`) is not a near-match pattern.
        if (sep.includes("*")) ok = false;
        seps.push(/^\s+$/.test(sep) ? " " : sep);
      }
    });
    if (ok) out.push({ word, entry, parts, seps });
  }
  return out;
}

type Fit = "exact" | "inflection" | "typo" | undefined;

interface Token {
  start: number;
  end: number;
  /** Lower case, its stem, and how many letters it has. */
  lower: string;
  stem: string;
  letters: number;
}

/**
 * How TOKEN fits PART; typos only when TYPOS. A typo is compared as written, and
 * without a final `s` the part does not have, so `diagarms` is a typo of
 * `diagram`. Stems are not compared for typos: `discuss` and `dismissal` have
 * stems one letter apart.
 */
function fit(token: Token, part: Part, typos: boolean): Fit {
  const { lower } = token;
  if (part.star) return lower.startsWith(part.text) ? "exact" : undefined;
  if (lower === part.text) return "exact";
  if (token.stem === part.stem) return "inflection";
  if (!typos || part.letters < TYPO_MIN_LETTERS || token.letters < TYPO_MIN_LETTERS) return undefined;
  const limit = part.letters >= TWO_TYPOS_LETTERS ? 2 : 1;
  if (editDistance(lower, part.text, limit) <= limit) return "typo";
  const singular = lower.endsWith("s") && !part.text.endsWith("s") ? lower.slice(0, -1) : "";
  return singular && editDistance(singular, part.text, limit) <= limit ? "typo" : undefined;
}

/** Whether TOKENS[i..] fit RULE's parts with its separators in LINE; returns the hit. */
function fitAt(line: number, source: string, tokens: Token[], i: number, rule: NearRule, typos: boolean): NearHit | undefined {
  const { parts, seps } = rule;
  if (i + parts.length > tokens.length) return undefined;
  let typo: NearHit["typo"];
  let inflected = false;
  for (let k = 0; k < parts.length; k++) {
    const token = tokens[i + k];
    if (k > 0) {
      const between = source.slice(tokens[i + k - 1].end, token.start);
      if (seps[k - 1] === " " ? !/^\s+$/.test(between) : between !== seps[k - 1]) return undefined;
    }
    const how = fit(token, parts[k], typos);
    if (!how) return undefined;
    if (how === "typo") {
      if (typo) return undefined;
      typo = { start: token.start, end: token.end, part: parts[k].text };
    } else if (how === "inflection") inflected = true;
  }
  if (!typo && !inflected) return undefined;
  const start = tokens[i].start;
  const end = tokens[i + parts.length - 1].end;
  return { line, start, end, matched: source.slice(start, end), word: rule.word, entry: rule.entry, kind: typo ? "typo" : "inflection", typo };
}

/**
 * The near matches of RULES in what a scan of a document left once its words were
 * blanked out, in order of line and column. Inflections are looked for first,
 * then typos, longest word first each time, so `cards` is read as `card` before it
 * is read as a typo of another word. Given the file's PATH in the project, places
 * marked "not this idea here" by their text are left out. Without TYPOS, only
 * inflections are looked for, where no hints are shown.
 */
export function findNear(rules: NearRule[], { rest, lines }: Pick<Scan, "rest" | "lines">, path?: string, typos = true): NearHit[] {
  const hits: NearHit[] = [];
  rest.forEach((source, line) => {
    if (!source.trim()) return;
    const tokens: Token[] = [...source.matchAll(TOKEN)].map((m) => {
      const lower = m[0].toLowerCase();
      return { start: m.index, end: m.index + m[0].length, lower, stem: stem(lower), letters: letters(lower) };
    });
    const taken = new Array<boolean>(tokens.length).fill(false);
    const free = (i: number, n: number) => {
      for (let k = i; k < i + n; k++) if (taken[k]) return false;
      return true;
    };
    for (const pass of typos ? [false, true] : [false]) {
      for (const rule of rules) {
        for (let i = 0; i < tokens.length; i++) {
          if (!free(i, rule.parts.length)) continue;
          const hit = fitAt(line, source, tokens, i, rule, pass);
          if (!hit) continue;
          hits.push(hit);
          taken.fill(true, i, i + rule.parts.length);
        }
      }
    }
  });
  hits.sort((a, b) => a.line - b.line || a.start - b.start);
  if (path === undefined) return hits;
  return hits.filter((h) => !marked(h, path, lines, oneLine(h.matched)));
}

/**
 * The near matches worth a hint: a word its entry retired, inflected or misspelt,
 * and any word misspelt. An inflection of a term or an open entry's word is how
 * the word is used, so it is no hint.
 */
export function nearHints(hits: NearHit[]): NearHit[] {
  return hits.filter((h) => h.kind === "typo" || isRetired(h.entry, h.word));
}

/**
 * The near matches that read as their word: an inflection of a term or an open
 * entry's word (`hover cards`), which gets the word's card and colour. The `terms`
 * tool's index counts the same ones, with the same stemmers.
 */
export function inflectedUses(hits: NearHit[]): NearHit[] {
  return hits.filter((h) => h.kind === "inflection" && !isRetired(h.entry, h.word));
}

/** A hint's text: `"hover summaries" looks like "hover summary", retired: use "hover card" (T1)`. */
export function nearMessage(hit: Pick<NearHit, "matched" | "word" | "entry">): string {
  const looks = `"${oneLine(hit.matched)}" looks like "${hit.word}"`;
  return isRetired(hit.entry, hit.word) ? `${looks}, retired: use "${hit.entry.term}" (T${hit.entry.id})` : `${looks} (T${hit.entry.id})`;
}

/**
 * Whether "Retire it too" applies: an inflection of a retired word, which becomes a
 * retired word itself. A typo is not retired, so the shared list holds no misspellings.
 */
export function canRetire(hit: Pick<NearHit, "kind" | "word" | "entry">): boolean {
  return hit.kind === "inflection" && isRetired(hit.entry, hit.word);
}

/** "Retire it too", saying what it does: `Retire "pictures" too, for "diagram" (T2)`. */
export function retireTitle(hit: Pick<NearHit, "matched" | "entry">): string {
  return `Retire "${wordToRetire(hit.matched)}" too, for "${hit.entry.term}" (T${hit.entry.id})`;
}

/** What Replace writes over a hint, where on the hit's line, and the whole hit as it will read. */
export interface NearFix {
  start: number;
  end: number;
  text: string;
  reads: string;
}

/**
 * Replace for a hint. A retired word, inflected or misspelt, becomes the term; a
 * misspelt term or open word gets only its misspelt token put right. Either keeps
 * a capital and an English plural, as `replacement` does.
 */
export function nearReplacement(hit: NearHit): NearFix {
  if (isRetired(hit.entry, hit.word) || !hit.typo) {
    const text = isRetired(hit.entry, hit.word) ? replacement(hit.matched, hit.entry.term) : hit.matched;
    return { start: hit.start, end: hit.end, text, reads: text };
  }
  const { start, end, part } = hit.typo;
  const text = replacement(hit.matched.slice(start - hit.start, end - hit.start), part);
  return { start, end, text, reads: oneLine(hit.matched.slice(0, start - hit.start) + text + hit.matched.slice(end - hit.start)) };
}

/**
 * The word "Retire it too" gives the entry for an inflection of a retired word, as
 * `terms` keeps words: spaces collapsed, and a capital that only starts a sentence
 * made small.
 */
export function wordToRetire(matched: string): string {
  const text = oneLine(matched);
  const first = text.match(TOKEN)?.[0] ?? "";
  const sentenceCapital = first.length > 1 && first[0] !== first[0].toLowerCase() && first.slice(1) === first.slice(1).toLowerCase();
  return sentenceCapital ? text[0].toLowerCase() + text.slice(1) : text;
}
