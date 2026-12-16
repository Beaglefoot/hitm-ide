// Renaming a term (P28): what each place of the term becomes. The terms server
// finds the places, as find references does, and writes the new term at each in
// the text's own case and number; a code name in a comment in the name's own
// style; a diagram's [[term]] label in a ```mermaid fence, which prose reading
// skips, as its label. VS Code's client adds the code names in the code, renamed
// by each language's own rename, and shows them all in one Refactor Preview; once
// it is applied, `terms rename` makes the new term the entry's, the old one retired.
// Free of VS Code and the language server library, so tests run in Node.

import { renamed } from "./codeNames.ts";
import { WIKI_IN_DIAGRAM } from "./diagram.ts";
import { looksPlural, pluralize, type Place, type TermHit } from "./termMatch.ts";
import type { TermEntry } from "./types.ts";

/**
 * Where a place goes in the Refactor Preview: with the term as written, in its
 * case and number; an inflection the rename cannot write (`наборы фич`), to check
 * by hand; a diagram's label.
 */
export type RenameGroup = "places" | "inflections" | "diagrams";

/** One place to write: where, what, and its group in the preview. */
export interface RenameEdit extends Place {
  text: string;
  group: RenameGroup;
}

/** Each group's heading in the Refactor Preview. */
export function groupLabel(group: RenameGroup, term: string): string {
  if (group === "inflections") return `Other forms of "${term}": tick the ones to change`;
  if (group === "diagrams") return "Diagram labels";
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
      out.push({ ...h.name, text: renamed(name, h.start - h.name.start, h.end - h.name.start, to), group: "places" });
      continue;
    }
    out.push({ line: h.line, start: h.start, end: h.end, text: renamedWord(h.matched, entry.term, to), group: plainForm(h.matched, entry.term) ? "places" : "inflections" });
  }
  return out;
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
