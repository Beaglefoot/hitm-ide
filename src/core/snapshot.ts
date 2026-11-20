// Reads the project's term list and a session's decision ledger, and tells the
// caller when either changes. File locations come from the `terms` and `dec`
// tools themselves, so this follows whatever project rules they use.

import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFile, readFileSync, unwatchFile, watchFile, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import type { Decision, Snapshot, TermEntry } from "./types.ts";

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

export function parseTerms(data: unknown): TermEntry[] {
  const entries = (data as { entries?: unknown[] } | undefined)?.entries;
  if (!Array.isArray(entries)) return [];
  return entries.map((raw) => {
    const e = raw as Record<string, unknown>;
    const words = e.words && typeof e.words === "object" ? Object.keys(e.words) : [];
    const status = e.status === "settled" || e.status === "dismissed" ? e.status : "open";
    return { id: Number(e.id), status, idea: str(e.idea), rec: str(e.rec), term: str(e.term), words };
  });
}

export function parseDecisions(data: unknown): Decision[] {
  const rows = (data as { decisions?: unknown[] } | undefined)?.decisions;
  if (!Array.isArray(rows)) return [];
  return rows.map((raw) => {
    const d = raw as Record<string, unknown>;
    return {
      id: Number(d.id),
      status: d.status === "decided" ? "decided" : "open",
      text: str(d.text),
      rec: str(d.rec),
      answer: str(d.answer),
    };
  });
}

export async function readSnapshot(sessionId: string, project: string, where: Locations): Promise<Snapshot> {
  const [terms, decisions] = await Promise.all([readJson(where.terms), readJson(where.decisions)]);
  return { sessionId, project, terms: parseTerms(terms), decisions: parseDecisions(decisions) };
}

/**
 * Watches both files and calls back with a fresh snapshot. Polls file stats:
 * the tools replace files by rename, and either file may not exist yet.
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
  const paths = [where.terms, where.decisions];
  for (const path of paths) watchFile(path, { interval: 700 }, reload);
  return () => {
    stopped = true;
    for (const path of paths) unwatchFile(path, reload);
  };
}
