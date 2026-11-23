// The conversation's outline: phases of work, the user's messages in them, and what
// each message's turn brought in. Also the prompt that labels turns with their kind
// of work, and reading its answer. Free of VS Code.

import { whereRaised } from "./lists.ts";
import { findTickets } from "./markup.ts";
import { PHASES, type Entry, type MarkupSettings, type OutlineItem, type OutlinePhase, type PhaseKind, type SideInfo, type Snapshot, type TermEntry } from "./types.ts";

/** A user message and everything after it up to the next one. */
export interface Turn {
  message: Entry;
  entries: Entry[];
}

/** The conversation as turns; entries before the first user message belong to none. */
export function turns(entries: Entry[]): Turn[] {
  const out: Turn[] = [];
  for (const e of entries) {
    if (e.kind === "user") out.push({ message: e, entries: [e] });
    else out[out.length - 1]?.entries.push(e);
  }
  return out;
}

/** The `terms propose` call that filed a term. Undefined when it is not in the history. */
export function whereProposed(entries: Entry[], t: TermEntry): string | undefined {
  // The call's text is the command's first line; quoting may change the idea from
  // its first quote mark on.
  const start = t.idea.slice(0, 30).split(/['"\\$`]/)[0];
  if (start.length < 8) return undefined;
  return entries.find((e) => e.kind === "tool" && /\bterms\b.*\bpropose\b/.test(e.text) && e.text.includes(start))?.id;
}

const firstLine = (text: string) => {
  const line = text.split("\n").find((l) => l.trim())?.trim() ?? "";
  return line.length > 100 ? line.slice(0, 99) + "…" : line;
};

/**
 * Turns grouped into phases. A turn not yet labelled joins the phase before it, so
 * the newest message does not jump about while Claude works. A side discussion sits
 * under the turn its passage was selected in.
 */
/** `confirmed` says whether a bare #12 is an issue the host knows; until then it is not listed. */
export function outline(
  entries: Entry[],
  snapshot: Snapshot,
  settings: MarkupSettings,
  sides: SideInfo[] = [],
  confirmed: (key: string) => boolean = () => false,
): OutlinePhase[] {
  const all = turns(entries);
  const turnOf = new Map<string, number>();
  all.forEach((t, i) => t.entries.forEach((e) => turnOf.set(e.id, i)));
  const pos = new Map(entries.map((e, i) => [e.id, i]));
  const items: OutlineItem[][] = all.map(() => []);
  const add = (item: OutlineItem) => {
    const i = turnOf.get(item.entryId);
    if (i !== undefined) items[i].push(item);
  };

  for (const d of [...snapshot.decisions].sort((a, b) => a.id - b.id)) {
    const at = whereRaised(entries, d);
    if (at) add({ kind: "decision", key: `D${d.id}`, entryId: at });
  }
  for (const t of [...snapshot.terms].sort((a, b) => a.id - b.id)) {
    if (t.status === "dismissed") continue;
    const at = whereProposed(entries, t);
    if (at) add({ kind: "term", key: `T${t.id}`, entryId: at });
  }
  const seen = new Set<string>();
  for (const e of entries) {
    if (e.kind !== "user" && e.kind !== "assistant") continue;
    for (const key of findTickets(e.text, settings, confirmed)) {
      if (seen.has(key)) continue;
      seen.add(key);
      add({ kind: "ticket", key, entryId: e.id });
    }
  }
  for (const side of [...sides].sort((a, b) => a.id - b.id)) add({ kind: "side", key: `S${side.id}`, entryId: side.anchorId });

  const phases: OutlinePhase[] = [];
  all.forEach((t, i) => {
    const message = {
      n: t.message.n ?? 0,
      entryId: t.message.id,
      text: firstLine(t.message.text),
      // In the order they came up; a stable sort keeps decisions, terms, tickets, side discussions in that order.
      items: items[i].sort((a, b) => (pos.get(a.entryId) ?? 0) - (pos.get(b.entryId) ?? 0)),
    };
    const last = phases[phases.length - 1];
    const phase = t.message.phase;
    if (last && (!phase || phase === last.phase)) last.messages.push(message);
    else phases.push({ ...(phase ? { phase } : {}), messages: [message] });
  });
  return phases;
}

const cut = (text: string, n: number) => (text.length > n ? text.slice(0, n - 1) + "…" : text);

/** One turn as the labelling prompt shows it: the message, the tools run, the reply's start. */
function describe(t: Turn): string {
  const tools = t.entries.filter((e) => e.kind === "tool").map((e) => `${e.tool ?? "tool"}: ${cut(e.text, 100)}`);
  const reply = t.entries.filter((e) => e.kind === "assistant").map((e) => e.text).join("\n\n");
  const lines = [`M${t.message.n}: ${cut(t.message.text.trim(), 600)}`];
  if (tools.length) lines.push(`Tools: ${tools.slice(0, 12).join("; ")}${tools.length > 12 ? `; and ${tools.length - 12} more` : ""}`);
  if (reply) lines.push(`Reply: ${cut(reply.trim(), 400)}`);
  return lines.join("\n");
}

/** The prompt that labels turns; previous is the label of the turn before them. */
export function labelPrompt(batch: Turn[], previous?: PhaseKind): string {
  return `Label each turn of a conversation between a user and Claude, a coding agent, with the kind of work it was. Use exactly one of these words:
- designing: settling how something should work, planning, putting or answering decisions
- building: writing or changing code or documents to make something
- debugging: finding out why something fails, and fixing it
- reviewing: reading changes or code to judge them
- testing: writing or running checks to see whether something works
- deploying: releasing, publishing, pushing, installing
- researching: finding out how something works or what exists
A short follow-up, such as agreeing or a yes, takes the kind of work it continues.
${previous ? `The turn before these was ${previous}.\n` : ""}
Answer with one line per turn, "M<number> <word>", and nothing else.

${batch.map(describe).join("\n\n")}`;
}

/** Reads the labeller's answer: message number to label, for the numbers asked about. */
export function parseLabels(answer: string, asked: number[]): Map<number, PhaseKind> {
  const want = new Set(asked);
  const out = new Map<number, PhaseKind>();
  for (const m of answer.matchAll(/\bM(\d+)\W+([a-z]+)/gi)) {
    const n = Number(m[1]);
    const word = m[2].toLowerCase() as PhaseKind;
    if (want.has(n) && PHASES.includes(word)) out.set(n, word);
  }
  return out;
}
