// Reads the project's term list and a session's decision ledger, and tells the
// caller when either changes. File locations come from the `terms` and `dec`
// tools themselves, so this follows whatever project rules they use.

import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFile, readFileSync, unwatchFile, watchFile, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { spreads } from "./termMatch.ts";
import { indexPath } from "./termIndex.ts";
import type { Decision, Origin, Snapshot, TermEntry } from "./types.ts";

const run = promisify(execFile);

async function toolPath(tool: string, cwd: string, sessionId: string): Promise<string | undefined> {
  try {
    const env = { ...process.env, CLAUDE_CODE_SESSION_ID: sessionId };
    const { stdout } = await run(tool, ["path"], { cwd, env, timeout: 5000 });
    return stdout.trim() || undefined;
  } catch {
    return undefined;
  }
}

export interface Locations {
  terms: string;
  decisions: string;
}

/** Asks `terms path` and `dec path`; falls back to <cwd>/.claude when a tool is missing. */
export async function locate(cwd: string, sessionId: string): Promise<Locations> {
  const [terms, decisions] = await Promise.all([
    toolPath("terms", cwd, sessionId),
    toolPath("dec", cwd, sessionId),
  ]);
  return {
    terms: terms ?? join(cwd, ".claude", "terms.json"),
    decisions: decisions ?? join(cwd, ".claude", "decisions", `${sessionId}.json`),
  };
}

/**
 * Creates an empty ledger for a session that has none, in the shape `dec` starts
 * from. `dec -s SESSION` only accepts sessions with a ledger file, and a side
 * discussion records into the main session's ledger with it.
 */
export function ensureLedger(path: string, sessionId: string): void {
  if (existsSync(path)) return;
  // The ledger lives at <project>/.claude/decisions/<session>.json.
  const project = dirname(dirname(dirname(path)));
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify({ project, session: sessionId, next_id: 1, decisions: [] }, null, 2) + "\n", { flag: "wx" });
}

/**
 * Copies a session's ledger to a session forked from it, so a conversation
 * continued as a copy keeps its decisions. Leaves an existing ledger alone.
 */
export function copyLedger(from: string, to: string, sessionId: string): boolean {
  if (!existsSync(from) || existsSync(to)) return false;
  const data = JSON.parse(readFileSync(from, "utf8")) as Record<string, unknown>;
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, JSON.stringify({ ...data, session: sessionId }, null, 2) + "\n", { flag: "wx" });
  return true;
}

function readJson(path: string): Promise<unknown> {
  return new Promise((resolve) => {
    readFile(path, "utf8", (err, text) => {
      if (err) return resolve(undefined);
      try {
        resolve(JSON.parse(text));
      } catch {
        resolve(undefined);
      }
    });
  });
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** An origin as `terms` and `dec` store it, `{session, message, gist}`, named as the origin OF an item; undefined without a session. */
export function parseOrigin(v: unknown, of?: string): Origin | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  if (!str(o.session)) return undefined;
  return {
    session: str(o.session),
    ...(str(o.message) ? { message: str(o.message) } : {}),
    ...(str(o.gist) ? { gist: str(o.gist) } : {}),
    ...(of ? { of } : {}),
  };
}

/** The `terms` tool's local file, next to its list: this clone's T numbers and the sightings. */
export function localTermsPath(terms: string): string {
  return join(dirname(terms), "terms.local.json");
}

function termEntry(e: Record<string, unknown>, id: number, words: string[]): TermEntry {
  const status = e.status === "settled" || e.status === "dismissed" ? e.status : "open";
  const entry: TermEntry = { id, status, idea: str(e.idea), rec: str(e.rec), term: str(e.term), words };
  const notHere = Array.isArray(e.not_here)
    ? e.not_here
        .filter((d): d is Record<string, unknown> => !!d && typeof d === "object")
        .map((d) => ({ path: str(d.path), word: str(d.word), near: str(d.near) }))
    : [];
  if (notHere.length) entry.notHere = notHere;
  const origin = parseOrigin(e.origin, `${entry.term || entry.rec} · T${id}`);
  if (origin) entry.origin = origin;
  return entry;
}

/**
 * The entries of the term list. The shared file keys entries by their term and
 * holds no numbers; the local file maps each key to its T number. An entry the
 * local file does not know yet is numbered as `terms` will number it: the next
 * numbers, oldest first. A list still in the old single file has its numbers.
 */
export function parseTerms(data: unknown, local?: unknown): TermEntry[] {
  const entries = (data as { entries?: unknown } | undefined)?.entries;
  if (Array.isArray(entries)) {
    return entries.map((raw) => {
      const e = raw as Record<string, unknown>;
      const words = e.words && typeof e.words === "object" ? Object.keys(e.words) : [];
      return termEntry(e, Number(e.id), words);
    });
  }
  if (!entries || typeof entries !== "object") return [];
  const own = (local ?? {}) as { ids?: Record<string, number>; next_id?: number };
  const ids = own.ids ?? {};
  let next = Number(own.next_id) || 1;
  const keyed = Object.entries(entries as Record<string, Record<string, unknown>>).map(([key, e]) => ({ key, e }));
  const unnumbered = keyed
    .filter(({ key }) => typeof ids[key] !== "number")
    .sort((a, b) => cmp(str(a.e.created), str(b.e.created)) || cmp(name(a.e, a.key).toLowerCase(), name(b.e, b.key).toLowerCase()));
  const numbered = new Map<string, number>(unnumbered.map(({ key }) => [key, next++]));
  return keyed
    .map(({ key, e }) => termEntry(e, ids[key] ?? numbered.get(key)!, Array.isArray(e.words) ? e.words.map(str) : []))
    .sort((a, b) => a.id - b.id);
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The name `terms` orders new entries by: the term, else the recommendation, else the first word. */
function name(e: Record<string, unknown>, key: string): string {
  const first = Array.isArray(e.words) ? str(e.words[0]) : "";
  return str(e.term) || str(e.rec) || first || key;
}

/** A ledger row's status; a row promoted before `promoted` was a status has `decided` and an ADR id. */
function statusOf(d: Record<string, unknown>): Decision["status"] {
  if (d.status === "promoted" || (d.status === "decided" && str(d.adr))) return "promoted";
  return d.status === "decided" ? "decided" : "open";
}

export function parseDecisions(data: unknown): Decision[] {
  const rows = (data as { decisions?: unknown[] } | undefined)?.decisions;
  if (!Array.isArray(rows)) return [];
  return rows.map((raw) => {
    const d = raw as Record<string, unknown>;
    const origin = parseOrigin(d.origin, `D${Number(d.id)}: ${str(d.text)}`);
    return {
      id: Number(d.id),
      status: statusOf(d),
      text: str(d.text),
      rec: str(d.rec),
      answer: str(d.answer),
      ...(str(d.adr) ? { adr: str(d.adr) } : {}),
      ...(origin ? { origin } : {}),
    };
  });
}

export async function readSnapshot(sessionId: string, project: string, where: Locations): Promise<Snapshot> {
  const [terms, local, decisions, index] = await Promise.all([
    readJson(where.terms),
    readJson(localTermsPath(where.terms)),
    readJson(where.decisions),
    promisify(readFile)(indexPath(where.terms), "utf8").catch(() => ""),
  ]);
  const entries = parseTerms(terms, local);
  // How far each entry's words reach, for the card's last line, as the editor's hover says it.
  const reach = spreads(index, entries);
  for (const e of entries) {
    const spread = reach.get(e.id);
    if (spread) e.spread = spread;
  }
  return { sessionId, project, terms: entries, decisions: parseDecisions(decisions) };
}

/**
 * Watches the term list, its local file and the ledger, and calls back with a
 * fresh snapshot. Polls file stats: the tools replace files by rename, and any
 * of them may not exist yet.
 * Returns a function that stops watching.
 */
export function watchSnapshot(
  sessionId: string,
  project: string,
  where: Locations,
  onChange: (s: Snapshot) => void,
): () => void {
  let stopped = false;
  const reload = () => {
    void readSnapshot(sessionId, project, where).then((s) => {
      if (!stopped) onChange(s);
    });
  };
  const paths = [where.terms, localTermsPath(where.terms), where.decisions, indexPath(where.terms)];
  for (const path of paths) watchFile(path, { interval: 700 }, reload);
  return () => {
    stopped = true;
    for (const path of paths) unwatchFile(path, reload);
  };
}
