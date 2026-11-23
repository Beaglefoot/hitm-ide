// What the sidebar lists show: open decisions, terms, the tickets this
// conversation cites, and its side discussions. Plain rows, free of VS Code, so
// tests run in Node.

import { neighbours, type Citation, type TicketRecord } from "./tickets.ts";
import type { Decision, Entry, SideInfo, Snapshot, TermEntry } from "./types.ts";

export interface DecisionRows {
  open: Decision[];
  decided: Decision[];
}

/** Open decisions oldest first, as `dec` lists them; decided ones newest first. */
export function decisionRows(s: Snapshot): DecisionRows {
  return {
    open: s.decisions.filter((d) => d.status === "open").sort((a, b) => a.id - b.id),
    decided: s.decisions.filter((d) => d.status === "decided").sort((a, b) => b.id - a.id),
  };
}

export interface TermRows {
  open: TermEntry[];
  settled: TermEntry[];
}

/** Open proposals oldest first; settled terms by name. Dismissed entries are left out. */
export function termRows(s: Snapshot): TermRows {
  return {
    open: s.terms.filter((t) => t.status === "open").sort((a, b) => a.id - b.id),
    settled: s.terms.filter((t) => t.status === "settled").sort((a, b) => a.term.localeCompare(b.term)),
  };
}

/** The words to offer when settling a term: the recommendation first, then the others. */
export function settleChoices(t: TermEntry): string[] {
  const out: string[] = [];
  for (const w of [t.rec, ...t.words]) {
    if (w && !w.includes("*") && !out.some((x) => x.toLowerCase() === w.toLowerCase())) out.push(w);
  }
  return out;
}

export interface SideRows {
  open: SideInfo[];
  merged: SideInfo[];
}

/** Side discussions oldest first, open ones apart from merged ones. */
export function sideRows(sides: SideInfo[]): SideRows {
  const byId = [...sides].sort((a, b) => a.id - b.id);
  return { open: byId.filter((s) => s.status === "open"), merged: byId.filter((s) => s.status === "merged") };
}

export interface TicketRow {
  key: string;
  /** The newest place this conversation cites it. */
  last: Citation;
}

/** Tickets cited in these sessions (the main one and its side discussions), newest first. */
export function ticketRows(records: Iterable<TicketRecord>, sessions: Set<string>): TicketRow[] {
  const rows: TicketRow[] = [];
  for (const r of records) {
    const mine = r.cited.filter((c) => sessions.has(c.session));
    if (mine.length) rows.push({ key: r.key, last: mine[mine.length - 1] });
  }
  return rows.sort((a, b) => (a.last.at < b.last.at ? 1 : a.last.at > b.last.at ? -1 : a.key.localeCompare(b.key)));
}

/**
 * Tickets linked, at any distance, from the ones this conversation cites, but not
 * cited in it themselves: known to exist, never mentioned. By key.
 */
export function unmentionedTickets(records: Map<string, TicketRecord>, cited: string[]): string[] {
  const seen = new Set(cited);
  const out: string[] = [];
  const queue = [...cited];
  while (queue.length) {
    for (const l of neighbours(records, queue.shift()!)) {
      if (seen.has(l.key)) continue;
      seen.add(l.key);
      queue.push(l.key);
      if (records.has(l.key) && !records.get(l.key)!.missing) out.push(l.key);
    }
  }
  return out.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/**
 * Where Claude raised a decision: the first reply that cites it, else the `dec add`
 * call that recorded it. Undefined when neither is in the panel's history. A reply
 * written without the markup instructions cites it plainly: `D3`, `dec 3`.
 */
export function whereRaised(entries: Entry[], d: Decision): string | undefined {
  const cite = new RegExp(String.raw`\[\[\s*(?:D|#)${d.id}\s*\]\]`, "i");
  const plain = new RegExp(String.raw`(?<![\w/-])(?:D|/?dec\s+)${d.id}(?!\d)`);
  const reply = entries.find((e) => e.kind === "assistant" && (cite.test(e.text) || (e.unmarked === true && plain.test(e.text))));
  if (reply) return reply.id;
  const start = d.text.slice(0, 40);
  return entries.find((e) => e.kind === "tool" && /\bdec\b.*\badd\b/.test(e.text) && e.text.includes(start))?.id;
}
