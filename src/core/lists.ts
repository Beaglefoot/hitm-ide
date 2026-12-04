// What the sidebar lists show: open decisions, terms, the tickets this
// conversation cites, and its side discussions. Plain rows, free of VS Code, so
// tests run in Node.

import { neighbours, type Citation, type TicketRecord } from "./tickets.ts";
import type { Decision, DocItem, Entry, SideInfo, Snapshot, TermEntry } from "./types.ts";

export interface DecisionRows {
  open: Decision[];
  decided: Decision[];
  promoted: Decision[];
}

/** Open decisions oldest first, as `dec` lists them; decided and promoted ones newest first. */
export function decisionRows(s: Snapshot): DecisionRows {
  return {
    open: s.decisions.filter((d) => d.status === "open").sort((a, b) => a.id - b.id),
    decided: s.decisions.filter((d) => d.status === "decided").sort((a, b) => b.id - a.id),
    promoted: s.decisions.filter((d) => d.status === "promoted").sort((a, b) => b.id - a.id),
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

/** An ADR this conversation cites: its key (adr:20261106-163402) and the newest message that cites it. */
export interface AdrRow {
  key: string;
  entryId: string;
}

/** `[[adr:20261106-163402]]` or `ADR 20261106-163402`, as the panel reads them. */
const ADR_CITATION = /\[\[\s*adr:\s*(\d{8}-\d{6})\s*\]\]|(?<![\p{L}\p{N}_])ADR[ \u00a0](\d{8}-\d{6})(?!\d)/gu;
/** Code, which mentions rather than cites: fences and inline code. */
const CODE = /```[\s\S]*?(?:```|$)|`[^`\n]*`/g;

/**
 * The project's ADRs (decision files, P32) for the sidebar: those the user's
 * messages and Claude's replies cite, newest citation first, and the rest, active
 * ones first, each newest first. A citation of an id no file has is left out.
 */
export function adrRows(entries: Entry[], items: DocItem[]): { cited: AdrRow[]; uncited: string[] } {
  const known = new Map(items.filter((i) => i.decision).map((i) => [i.key, i]));
  const last = new Map<string, { entryId: string; at: number }>();
  entries.forEach((e, at) => {
    if (e.kind !== "user" && e.kind !== "assistant") return;
    for (const m of e.text.replace(CODE, " ").matchAll(ADR_CITATION)) {
      const key = `adr:${m[1] ?? m[2]}`;
      if (known.has(key)) last.set(key, { entryId: e.id, at });
    }
  });
  const cited = [...last].sort((a, b) => b[1].at - a[1].at).map(([key, { entryId }]) => ({ key, entryId }));
  const uncited = [...known.values()]
    .filter((i) => !last.has(i.key))
    .sort((a, b) => Number(a.decision!.replaced) - Number(b.decision!.replaced) || (a.key < b.key ? 1 : -1))
    .map((i) => i.key);
  return { cited, uncited };
}
