// Term words in a Markdown document, for the terms language server (P26): where
// each word of the term list appears, read as the `terms` tool reads prose, so a
// hover here and `terms where` agree on what counts. Also what a hover card on a
// word says, and where an entry is defined. Free of VS Code and the language
// server library, so tests run in Node.

import type { TermEntry } from "./types.ts";

/** A word of an entry found in a document. Lines are 0-based; columns count UTF-16 units, as LSP does. */
export interface TermHit {
  line: number;
  start: number;
  end: number;
  /** The text as written: `Hover cards`. */
  matched: string;
  /** The entry's word it matched: `hover card`. */
  word: string;
  entry: TermEntry;
  /** In a comment, the code name the word is part of (P29): `hoverCard`. What "not this idea here" marks there. */
  name?: Place;
}

const FENCE_OPEN = /^[ \t]{0,3}(`{3,}|~{3,})/;
const INLINE_CODE = /(`+)(.+?)\1/g;
const QUOTE = /^[ \t]{0,3}>/;
const WORD_CHAR = String.raw`[\p{L}\p{N}_]`;

export function splitLines(text: string): string[] {
  return text.split(/\r\n|\r|\n/);
}

/**
 * TEXT's lines with code fences, inline code and > quotes blanked out, so only
 * prose is read and positions still hold. A word mentioned as a word goes in
 * inline code and other people's wording in a quote, so neither is a use.
 */
export function prose(text: string): string[] {
  const out: string[] = [];
  let fence = "";
  for (const line of splitLines(text)) {
    const m = FENCE_OPEN.exec(line);
    if (fence) {
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length && !line.trim().slice(m[1].length).trim()) fence = "";
      out.push(" ".repeat(line.length));
    } else if (m) {
      fence = m[1];
      out.push(" ".repeat(line.length));
    } else if (QUOTE.test(line)) {
      out.push(" ".repeat(line.length));
    } else {
      out.push(line.replace(INLINE_CODE, (c) => " ".repeat(c.length)));
    }
  }
  return out;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** A word as `terms` matches it: whole words, any spaces between parts, a part ending in * takes any ending. */
export function wordRegExp(word: string): RegExp {
  const parts = word
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => (part.endsWith("*") ? escapeRegExp(part.slice(0, -1)) + `${WORD_CHAR}*` : escapeRegExp(part)));
  return new RegExp(`(?<!${WORD_CHAR})${parts.join(String.raw`\s+`)}(?!${WORD_CHAR})`, "giu");
}

/** The entries whose words are looked for: open and settled ones, as the index's terms provider reads them. */
export function indexed(entries: TermEntry[]): TermEntry[] {
  return entries.filter((e) => e.status !== "dismissed");
}

/** A word of an entry and the expression `terms` matches it with. */
export interface Rule {
  word: string;
  regex: RegExp;
  entry: TermEntry;
}

/** Rules for ENTRIES, longest word first, so a retired "view" does not fire inside "feature view". */
export function rules(entries: TermEntry[]): Rule[] {
  return indexed(entries)
    .flatMap((entry) => entry.words.map((word) => ({ word, regex: wordRegExp(word), entry })))
    .sort((a, b) => b.word.length - a.word.length);
}

const NEAR_WORDS = 4;
const WORD_RUN = new RegExp(`${WORD_CHAR}+`, "gu");

/**
 * What identifies a place on a prose LINE, as `terms rm N @ path:line` records it:
 * the text from START to END with up to four words on each side, spaces collapsed.
 */
export function near(line: string, start: number, end: number): string {
  const before = (line.slice(0, start).match(WORD_RUN) ?? []).slice(-NEAR_WORDS);
  const after = (line.slice(end).match(WORD_RUN) ?? []).slice(0, NEAR_WORDS);
  return [...before, line.slice(start, end).split(/\s+/).filter(Boolean).join(" "), ...after].join(" ");
}

/** The text of a place as one line: `hover\n  cards` is `hover cards`. */
export function oneLine(text: string): string {
  return text.split(/\s+/).filter(Boolean).join(" ");
}

/**
 * Whether HIT, on a line of LINES (prose) in the project file PATH, is marked "not
 * this idea here": a mark of its word, or, given TEXT, of that text, as a near match
 * is marked by what is written there (`terms rm N @ … -w TEXT`).
 */
export function marked(hit: Pick<TermHit, "line" | "start" | "end" | "word" | "entry">, path: string, lines: string[], text?: string): boolean {
  const word = (text ?? hit.word).toLowerCase();
  const own = (hit.entry.notHere ?? []).filter((d) => d.path === path && d.word.toLowerCase() === word);
  if (!own.length) return false;
  const here = near(lines[hit.line], hit.start, hit.end).toLowerCase();
  return own.some((d) => d.near.toLowerCase() === here);
}

/**
 * Whether a place found in a document, on a line of its prose LINES, is marked "not
 * this idea here" in the project file PATH, by what such a not-here mark names: a
 * word in a code name by the whole name (P29), a near match (one with a `kind`) by
 * its text as written, any other by its entry's word.
 */
export function markedHere(hit: TermHit & { kind?: string }, path: string, lines: string[]): boolean {
  if (hit.name) return marked({ ...hit, ...hit.name }, path, lines, lines[hit.name.line].slice(hit.name.start, hit.name.end));
  return marked(hit, path, lines, hit.kind ? oneLine(hit.matched) : undefined);
}

/** Where `terms rm` and `terms reopen` are pointed for a place: a word in a code name at the name's start. */
export function markPlace(hit: TermHit): Place {
  return hit.name ?? hit;
}

/**
 * Each word of the entries in TEXT's prose, in order of line and column. Given the
 * file's PATH in the project (`/` separators), places marked "not this idea here"
 * are left out, as the `terms` tool leaves them out of its index.
 */
export function findWords(ruleList: Rule[], text: string, path?: string): TermHit[] {
  return scan(ruleList, text, path).hits;
}

/** What one reading of a document finds: its words, its prose lines, and those lines with every word blanked out. */
export interface Scan {
  hits: TermHit[];
  lines: string[];
  rest: string[];
}

/**
 * Reads TEXT as findWords does, keeping the prose lines and what is left of them
 * once every word is blanked, marked places too, so near matches are looked for
 * only in the rest.
 */
export function scan(ruleList: Rule[], text: string, path?: string): Scan {
  const hits: TermHit[] = [];
  const lines = prose(text);
  const rests = lines.map((source, line) => {
    const found = scanLine(ruleList, source, line);
    hits.push(...found.hits);
    return found.rest;
  });
  const kept = path === undefined || !ruleList.some((r) => r.entry.notHere?.some((d) => d.path === path)) ? hits : hits.filter((h) => !marked(h, path, lines));
  return { hits: kept, lines, rest: rests };
}

/**
 * The words in one line of prose, SOURCE, as LINE, in order of column, and the line
 * with each blanked out: what scan does for every line. The panel reads the user's
 * messages with it, a run of text at a time.
 */
export function scanLine(ruleList: Rule[], source: string, line = 0): { hits: TermHit[]; rest: string } {
  let rest = source;
  const hits: TermHit[] = [];
  for (const { word, regex, entry } of ruleList) {
    regex.lastIndex = 0;
    for (const m of rest.matchAll(regex)) {
      hits.push({ line, start: m.index, end: m.index + m[0].length, matched: m[0], word, entry });
    }
    rest = rest.replace(regex, (w) => " ".repeat(w.length));
  }
  return { hits: hits.sort((a, b) => a.start - b.start), rest };
}

/** The hit under a position, if any; a cursor right after a word still counts. */
export function hitAt<H extends TermHit>(hits: H[], line: number, character: number): H | undefined {
  return hits.find((h) => h.line === line && h.start <= character && character <= h.end);
}

/** The entry's name: its term, else its recommendation, else its first word. */
export function entryName(entry: TermEntry): string {
  return entry.term || entry.rec || entry.words[0] || `T${entry.id}`;
}

/**
 * "Not this idea here", naming the idea it is not, by its settled term or else its
 * recommendation, since the word alone does not say which idea is meant:
 * `Not this idea here: "pop-up" is not "hover card" (T1) in this place`. In a code
 * name, which name: `"picture" in "pictureView"`.
 */
export function notHereTitle(matched: string, entry: TermEntry, name?: string): string {
  const text = oneLine(matched);
  const what = name && name !== text ? `"${text}" in "${name}"` : `"${text}"`;
  return `Not this idea here: ${what} is not "${entryName(entry)}" (T${entry.id}) in this place`;
}

/** Count here again, taking a not-here mark back: `Count here again: "pop-up" is "hover card" (T1) in this place`. */
export function countAgainTitle(matched: string, entry: TermEntry, name?: string): string {
  const text = oneLine(matched);
  const what = name && name !== text ? `"${text}" in "${name}"` : `"${text}"`;
  return `Count here again: ${what} is "${entryName(entry)}" (T${entry.id}) in this place`;
}

/** True when WORD is one the settled ENTRY retired. */
export function isRetired(entry: TermEntry, word: string): boolean {
  return entry.status === "settled" && word.toLowerCase() !== entry.term.toLowerCase();
}

/** The hits of words their settled entries retired: what the server flags as diagnostics (P27). */
export function retiredHits(hits: TermHit[]): TermHit[] {
  return hits.filter((h) => isRetired(h.entry, h.word));
}

/** A diagnostic's text for a retired word, as written: `"pop-ups" is retired: use "hover card" (T1)`. */
export function retiredMessage(hit: Pick<TermHit, "matched" | "entry">): string {
  return `"${oneLine(hit.matched)}" is retired: use "${hit.entry.term}" (T${hit.entry.id})`;
}

const LAST_LATIN_WORD = /(\p{Script=Latin}+)$/u;

/** Whether TEXT ends in what reads as an English plural: `pop-ups`, `summaries`; not `focus`, `class`, `analysis`. */
export function looksPlural(text: string): boolean {
  const last = LAST_LATIN_WORD.exec(text)?.[1].toLowerCase() ?? "";
  return last.length > 2 && last.endsWith("s") && !/(ss|us|is)$/.test(last);
}

/** PHRASE with its last word in the English plural: `hover cards`, `boxes`, `entries`. */
export function pluralize(phrase: string): string {
  const m = LAST_LATIN_WORD.exec(phrase);
  if (!m) return phrase;
  const word = m[1];
  const lower = word.toLowerCase();
  const more = /(s|x|z|ch|sh)$/.test(lower) ? word + "es" : /[^aeiou]y$/.test(lower) ? word.slice(0, -1) + "ies" : word + "s";
  return phrase.slice(0, m.index) + more;
}

/**
 * The term to write in place of MATCHED: capitalised when MATCHED starts with a
 * capital and the term with a small letter, so `Pop-up` becomes `Hover card`; and
 * plural when MATCHED reads as an English plural and the term does not, so
 * `pop-ups` becomes `hover cards`.
 */
export function replacement(matched: string, term: string): string {
  const [first = ""] = matched;
  const capital = first !== first.toLowerCase() && first === first.toUpperCase();
  const word = looksPlural(matched) && !looksPlural(term) ? pluralize(term) : term;
  return capital && word[0] === word[0]?.toLowerCase() ? word[0].toUpperCase() + word.slice(1) : word;
}

/** The column `terms rm … @ path:line:COL` takes for UTF-16 offset START on LINE: from 1, in characters. */
export function charColumn(line: string, start: number): number {
  return [...line.slice(0, start)].length + 1;
}

/**
 * The semantic token types the server colours words with, in legend order. The
 * extension declares them and their default colours (package.json).
 */
export const TOKEN_TYPES = ["hitmTerm", "hitmRetiredWord", "hitmOpenWord"] as const;
/**
 * The terms server's types for the references a Markdown file cites (P68), after
 * the term list's in its legend: a link (a plan item, a heading, a file), a ticket,
 * a missing item.
 */
export const REF_TOKEN_TYPES = ["hitmReference", "hitmTicket", "hitmMissingReference"] as const;

/** A hit's token type: a settled term, a word its entry retired, or a word of an open entry. */
export function tokenType(hit: Pick<TermHit, "word" | "entry">): (typeof TOKEN_TYPES)[number] {
  if (hit.entry.status === "open") return "hitmOpenWord";
  return isRetired(hit.entry, hit.word) ? "hitmRetiredWord" : "hitmTerm";
}

/** HITS as LSP semantic tokens: five numbers each, line and start relative to the token before. */
export function semanticTokens(hits: TermHit[]): number[] {
  return encodeTokens(hits.map((h) => ({ line: h.line, start: h.start, end: h.end, type: TOKEN_TYPES.indexOf(tokenType(h)) })));
}

/** LSP semantic tokens back into places, each with its index in the legend. */
export function decodeTokens(data: ArrayLike<number>): Array<Place & { type: number }> {
  const out: Array<Place & { type: number }> = [];
  let line = 0;
  let start = 0;
  for (let i = 0; i + 4 < data.length; i += 5) {
    if (data[i]) {
      line += data[i];
      start = data[i + 1];
    } else start += data[i + 1];
    out.push({ line, start, end: start + data[i + 2], type: data[i + 3] });
  }
  return out;
}

/** Places, each with its index in the legend, as LSP semantic tokens, in order. */
export function encodeTokens(tokens: Array<Place & { type: number }>): number[] {
  const data: number[] = [];
  let line = 0;
  let start = 0;
  for (const t of [...tokens].sort((a, b) => a.line - b.line || a.start - b.start)) {
    const deltaLine = t.line - line;
    data.push(deltaLine, deltaLine ? t.start : t.start - start, t.end - t.start, t.type, 0);
    line = t.line;
    start = t.start;
  }
  return data;
}

/** Where the words of an entry appear in the project, for the card's last line. */
export interface Spread {
  places: number;
  files: number;
}

const code = (word: string): string => "`" + word.replace(/`/g, "") + "`";

// The wording of a term's card, shared by the editor's hover (hoverMarkdown) and
// the panel's cards (webview/cards.ts), so both say the same thing.

/** An entry's words other than its name: the words a settled term retired, or an open entry's other words. */
export function otherWords(entry: TermEntry): string[] {
  const name = entryName(entry).toLowerCase();
  return entry.words.filter((w) => w.toLowerCase() !== name);
}

/** What the card calls them: `Not` for a settled term, as the glossary and CLAUDE.md do; else `Other words`. */
export function otherWordsLabel(entry: TermEntry): string {
  return entry.status === "settled" ? "Not" : "Other words";
}

/** The card's last line: `3 places in 1 file`; "" when there are none. */
export function placesText(spread: Spread | undefined): string {
  if (!spread?.places) return "";
  return `${spread.places} ${spread.places === 1 ? "place" : "places"} in ${spread.files} ${spread.files === 1 ? "file" : "files"}`;
}

/** What an open entry's card says after its name: it is only recommended. */
export const OPEN_STATUS = "open, recommended, not settled";

/** The hover card for a hit, as Markdown. */
export function hoverMarkdown(hit: Pick<TermHit, "word" | "matched" | "entry">, spread?: Spread): string {
  const { entry, word, matched } = hit;
  const name = entryName(entry);
  const lines: string[] = [];
  if (entry.status === "open") {
    lines.push(`**${name}** · T${entry.id} · ${OPEN_STATUS}`);
  } else if (isRetired(entry, word)) {
    // As written, so `throttles` rather than the pattern `throttle*` it matched.
    lines.push(`${code(matched.replace(/\s+/g, " "))} is retired: use **${name}** · T${entry.id}`);
  } else {
    lines.push(`**${name}** · T${entry.id}`);
  }
  if (entry.idea) lines.push("", entry.idea);
  const others = otherWords(entry);
  if (others.length) lines.push("", `${otherWordsLabel(entry)}: ${others.map(code).join(", ")}`);
  const places = placesText(spread);
  if (places) lines.push("", places);
  return lines.join("\n");
}

/** How far each entry's words reach in the project, by its id, from the index's text: what the cards' last line says. */
export function spreads(indexText: string, entries: TermEntry[]): Map<number, Spread> {
  const out = new Map<number, Spread>();
  let data: unknown;
  try {
    data = JSON.parse(indexText);
  } catch {
    return out;
  }
  const files = (data as { files?: Record<string, { hits?: unknown[] }> } | null)?.files;
  if (!files || typeof files !== "object") return out;
  const owner = new Map<string, number>();
  for (const e of entries) for (const w of e.words) owner.set(w, e.id);
  const places = new Map<number, number>();
  const inFiles = new Map<number, Set<string>>();
  for (const [path, file] of Object.entries(files)) {
    for (const h of Array.isArray(file?.hits) ? file.hits : []) {
      const id = Array.isArray(h) ? owner.get(h[3]) : undefined;
      if (id === undefined) continue;
      places.set(id, (places.get(id) ?? 0) + 1);
      inFiles.set(id, (inFiles.get(id) ?? new Set()).add(path));
    }
  }
  for (const [id, n] of places) out.set(id, { places: n, files: inFiles.get(id)!.size });
  return out;
}

/** Where an entry is defined in a file: a line and the columns of its name. */
export interface Place {
  line: number;
  start: number;
  end: number;
}

/**
 * The entry's place in the term list's text: the line of its key, `"hover card": {`.
 * The list keys a settled entry by its term and an open one by its recommendation.
 */
export function entryInList(text: string, entry: TermEntry): Place | undefined {
  const lines = splitLines(text);
  for (const key of [entry.term, entry.rec, ...entry.words].filter(Boolean)) {
    const quoted = JSON.stringify(key);
    const line = lines.findIndex((l) => l.trimStart().startsWith(`${quoted}: {`));
    if (line >= 0) {
      const start = lines[line].indexOf(quoted);
      return { line, start, end: start + quoted.length };
    }
  }
  return undefined;
}

/**
 * The entry's place in the glossary, whose prose hits are HITS: the first heading
 * that names the term, else the first line that does. The team's format may not use
 * headings, so a plain line is the fallback; only a settled term has an entry there.
 */
export function entryInGlossary(text: string, hits: TermHit[], entry: TermEntry): Place | undefined {
  if (entry.status !== "settled") return undefined;
  const lines = splitLines(text);
  const own = hits.filter((h) => h.entry === entry && h.word.toLowerCase() === entry.term.toLowerCase());
  const at = own.find((h) => /^ {0,3}#{1,6}\s/.test(lines[h.line] ?? "")) ?? own[0];
  return at && { line: at.line, start: at.start, end: at.end };
}

/** The index `places` keeps (ADR 20261221-084942), as far as the terms provider's part goes. */
interface PlacesIndex {
  providers?: { terms?: { state?: { glossary?: { path?: unknown } } } };
  files?: Record<string, { places?: { terms?: { hits?: unknown[] } } }>;
}

function parseIndex(indexText: string): PlacesIndex | undefined {
  try {
    const data = JSON.parse(indexText) as PlacesIndex | null;
    return data && typeof data === "object" ? data : undefined;
  } catch {
    return undefined;
  }
}

/** The files the terms provider found any of WORDS in, from the index's text, and how many places. */
export function indexedFiles(indexText: string, words: string[]): Map<string, number> {
  const out = new Map<string, number>();
  const files = parseIndex(indexText)?.files;
  if (!files || typeof files !== "object") return out;
  const wanted = new Set(words);
  for (const [path, file] of Object.entries(files)) {
    const hits = file?.places?.terms?.hits;
    const n = (Array.isArray(hits) ? hits : []).filter((h) => Array.isArray(h) && wanted.has(h[3])).length;
    if (n) out.set(path, n);
  }
  return out;
}

/** The glossary's path in the project, from the index, once a glossary sync has run; else "". */
export function glossaryPath(indexText: string): string {
  const g = parseIndex(indexText)?.providers?.terms?.state?.glossary;
  return typeof g?.path === "string" ? g.path : "";
}
