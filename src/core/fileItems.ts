// What a file holds, for the Lists sidebar's section on the focused file (P96): the
// terms whose words it uses, retired ones flagged, and the ADRs, document
// references and tickets it cites, each with how often and where first. The terms
// server finds them as it does for the card's count; this groups them.
// Free of VS Code, so tests run in Node.

import type { RefAt } from "./hoverCard.ts";
import { isRetired, type TermHit } from "./termMatch.ts";
import type { DocItem, TermEntry } from "./types.ts";

/** How often an item appears in the file, and the first place, its line from 1. */
export interface FilePlace {
  places: number;
  line: number;
}

/** A term whose words the file uses; RETIRED when one of them is a word it retired. */
export interface FileTerm extends FilePlace {
  entry: TermEntry;
  retired: boolean;
}

/** A document reference the file cites: an ADR when its item is a decision file. */
export interface FileDocument extends FilePlace {
  item: DocItem;
}

export interface FileTicket extends FilePlace {
  key: string;
}

export interface FileItems {
  terms: FileTerm[];
  documents: FileDocument[];
  tickets: FileTicket[];
}

/** The focused file's items, as the sidebar gets them. */
export interface FileSection extends FileItems {
  /** The file, absolute; NAME is what the section's title shows. */
  path: string;
  name: string;
  /** The folder its project's terms are asked in. */
  folder: string;
  /** Tickets with a record linked at any distance from those it cites, which it never cites itself; by key. */
  unmentioned: string[];
}

/** A word of an entry at a place in the file (0-based, as the server finds it). */
export type FileHit = Pick<TermHit, "entry" | "word" | "line" | "start">;

/** A reference the file cites, resolved, at its line (0-based). */
export interface FileRef {
  line: number;
  start: number;
  at: RefAt;
}

/**
 * The file's items from its term words (HITS) and its resolved references (REFS):
 * one per entry, document item or ticket, counted, each at its first place. Terms
 * with a retired word come first, since those are the ones to change; then, like
 * the rest, in the order the file has them. Missing references and file paths are
 * left out.
 */
export function fileItems(hits: FileHit[], refs: FileRef[]): FileItems {
  const byPlace = <T extends { line: number; start: number }>(a: T, b: T) => a.line - b.line || a.start - b.start;
  const terms = new Map<number, FileTerm & { start: number }>();
  for (const h of [...hits].sort(byPlace)) {
    const had = terms.get(h.entry.id);
    const retired = isRetired(h.entry, h.word);
    if (had) {
      had.places++;
      had.retired ||= retired;
    } else terms.set(h.entry.id, { entry: h.entry, retired, places: 1, line: h.line + 1, start: h.start });
  }
  const documents = new Map<string, FileDocument>();
  const tickets = new Map<string, FileTicket>();
  for (const r of [...refs].sort(byPlace)) {
    const { at } = r;
    if (at.kind === "document") {
      const had = documents.get(at.item.key);
      if (had) had.places++;
      else documents.set(at.item.key, { item: at.item, places: 1, line: r.line + 1 });
    } else if (at.kind === "ticket") {
      const had = tickets.get(at.key);
      if (had) had.places++;
      else tickets.set(at.key, { key: at.key, places: 1, line: r.line + 1 });
    }
  }
  const sortedTerms = [...terms.values()].sort((a, b) => Number(b.retired) - Number(a.retired) || a.line - b.line || a.start - b.start);
  return {
    terms: sortedTerms.map(({ start: _start, ...t }) => t),
    documents: [...documents.values()],
    tickets: [...tickets.values()],
  };
}

/** "3 places", as a row's description says how often the file has its item. */
export function placesHere(n: number): string {
  return `${n} ${n === 1 ? "place" : "places"}`;
}
