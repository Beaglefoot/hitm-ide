// The project's index, kept by `places index` in `.claude/hitm/index.json` (ADR
// 20261221-090252), where the terms provider records where each entry's words appear.
// The editor runs the tool when files change and reads back what the terms provider
// keeps there: the conflicts the last glossary sync left, or why it could not run.
// Free of VS Code, so tests run in Node.

import { execFile } from "node:child_process";
import { readFile } from "node:fs";
import { dirname, join } from "node:path";
import { binary } from "./commands.ts";

export type Side = "terms" | "glossary";

/** A way to settle a conflict: the side that wins, and what that does, in the tool's words. */
export interface Choice {
  take: Side;
  does: string;
}

export interface GlossaryConflict {
  term: string;
  why: string;
  /** Each side's version, as `terms` describes it. */
  terms: string;
  glossary: string;
  /** Where the entry starts in the glossary; 0 when the glossary has none. */
  line: number;
  choices: Choice[];
}

export interface GlossaryState {
  /** The glossary's path in the project, when a glossary sync has run. */
  path: string;
  /** Why the last glossary sync could not run, or "". */
  problem: string;
  conflicts: GlossaryConflict[];
}

export const NO_GLOSSARY: GlossaryState = { path: "", problem: "", conflicts: [] };

/** The index, in `hitm/` beside the term list (`terms path`). */
export function indexPath(termsPath: string): string {
  return join(dirname(termsPath), "hitm", "index.json");
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** What the index keeps about the glossary; a missing or unreadable index has nothing. */
export function parseGlossary(text: string): GlossaryState {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return NO_GLOSSARY;
  }
  // ADR 20261208-160149: glossary sync's record is the terms provider's state.
  const g = (data as { providers?: { terms?: { state?: { glossary?: Record<string, unknown> } } } } | null)?.providers?.terms
    ?.state?.glossary;
  if (!g || typeof g !== "object") return NO_GLOSSARY;
  const conflicts = Array.isArray(g.conflicts) ? g.conflicts : [];
  return {
    path: str(g.path),
    problem: str(g.problem),
    conflicts: conflicts.map((c: Record<string, unknown>) => ({
      term: str(c.term),
      why: str(c.why),
      terms: str(c.terms),
      glossary: str(c.glossary),
      line: typeof c.line === "number" ? c.line : 0,
      choices: (Array.isArray(c.choices) ? c.choices : [])
        .filter((x: Record<string, unknown>) => x?.take === "terms" || x?.take === "glossary")
        .map((x: Record<string, unknown>) => ({ take: x.take as Side, does: str(x.does) })),
    })),
  };
}

export function readGlossary(path: string): Promise<GlossaryState> {
  return new Promise((resolve) => {
    readFile(path, "utf8", (err, text) => resolve(err ? NO_GLOSSARY : parseGlossary(text)));
  });
}

/** Runs `places index` in CWD; resolves to an error message, or "" when it ran. */
export function runIndex(cwd: string): Promise<string> {
  return new Promise((resolve) => {
    execFile(binary("places"), ["index"], { cwd, timeout: 120_000, maxBuffer: 4 << 20 }, (err, _stdout, stderr) => {
      resolve(err ? (stderr.trim() || err.message) : "");
    });
  });
}

/** A conflict, or why glossary sync could not run, placed on a line of the glossary (0-based). */
export interface ConflictMark {
  line: number;
  end: number;
  term: string;
  message: string;
  choices: Choice[];
}

const upper = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** What to mark in the glossary, whose text is TEXT: a conflict on the line its entry starts, else the first. */
export function conflictMarks(state: GlossaryState, text: string): ConflictMark[] {
  const lines = text.split("\n");
  const at = (line: number) => {
    const i = line > 0 && line <= lines.length ? line - 1 : 0;
    return { line: i, end: (lines[i] ?? "").length };
  };
  if (state.problem) {
    return [{ ...at(0), term: "", message: `Glossary sync could not run: ${state.problem}`, choices: [] }];
  }
  return state.conflicts.map((c) => ({
    ...at(c.line),
    term: c.term,
    message: `Conflict on '${c.term}': ${c.why}.\nterms.json: ${c.terms}\n${state.path}: ${c.glossary}`,
    choices: c.choices.map((x) => ({ take: x.take, does: upper(x.does) })),
  }));
}

/** Settles one conflict: `terms glossary sync --take SIDE TERM`. Resolves to an error message, or "". */
export function takeSide(cwd: string, side: Side, term: string): Promise<string> {
  return new Promise((resolve) => {
    execFile(binary("terms"), ["glossary", "sync", "--take", side, term], { cwd, timeout: 30_000 }, (err, _stdout, stderr) => {
      // Exit 1 only says other conflicts are left; a refusal comes with a message.
      resolve(stderr.trim() || (err && err.code !== 1 ? err.message : ""));
    });
  });
}
