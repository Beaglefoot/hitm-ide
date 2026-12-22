// Proposing a term from text selected in a conversation panel (P74): which
// selections can be one, and the `terms propose` call that files it. Free of
// VS Code, so the page, the extension and tests share it.

import type { TermEntry } from "./types.ts";

/** A term is a word or a short phrase: longer selections are passages, for Discuss. */
export const MAX_WORDS = 6;
export const MAX_LENGTH = 60;

/** The entry that already has WORD among its words, in any case. */
export function entryWithWord(terms: TermEntry[], word: string): TermEntry | undefined {
  const lower = word.toLowerCase();
  return terms.find((t) => t.words.some((w) => w.toLowerCase() === lower) || t.term.toLowerCase() === lower);
}

/**
 * The selection as a word to propose a term with: on one line, its spaces
 * collapsed and the punctuation around it trimmed. Undefined when it cannot be
 * one: longer than a short phrase, without a letter, holding a token `terms`
 * reads as an option (`-w`, `-r`, `@`), or already a word of an entry in TERMS.
 */
export function proposable(selection: string, terms: TermEntry[] = []): string | undefined {
  if (/[\r\n]/.test(selection.trim())) return undefined;
  const word = selection
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[\s"'“”‘’«»`([{<]+|[\s"'“”‘’«»`)\]}>.,;:!?]+$/gu, "");
  if (!word || word.length > MAX_LENGTH || !/\p{L}/u.test(word)) return undefined;
  const tokens = word.split(" ");
  if (tokens.length > MAX_WORDS || hasFlag(word)) return undefined;
  return entryWithWord(terms, word) ? undefined : word;
}

/** The tokens `terms` reads as its options, wherever they stand. */
const FLAGS = new Set(["-w", "--word", "-r", "--rec", "@"]);

/** Whether TEXT holds a token `terms propose` would read as an option, not as text. */
export function hasFlag(text: string): boolean {
  return text.trim().split(/\s+/).some((t) => FLAGS.has(t));
}

/**
 * The arguments of `terms propose` for IDEA with WORDS, recommending REC: each
 * part as its own arguments, which `terms` joins with spaces, so nothing passes
 * through a shell. A word without `@` was seen in the conversation.
 */
export function proposeArgs(idea: string, words: string[], rec: string): string[] {
  const split = (s: string) => s.trim().split(/\s+/).filter(Boolean);
  return ["propose", ...split(idea), ...words.flatMap((w) => ["-w", ...split(w)]), "-r", ...split(rec)];
}
