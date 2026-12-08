// Why a line is like that (P88): git blame names the commit that last changed each
// line of a file, and where that commit's message cites a decision the code does
// not, a CodeLens over those lines names it. Only the last commit counts, as blame
// reads it: one that only reformatted a line takes its place, unless git is told
// to skip it (`blame.ignoreRevsFile`), which blame here honours as git does.
// Kept free of VS Code: the terms server runs it.

import { execFile } from "node:child_process";
import type { DocItem } from "./types.ts";

/** A commit's id as blame and log print it: SHA-1 or SHA-256. */
const COMMIT = /^([0-9a-f]{40}|[0-9a-f]{64}) \d+ (\d+)(?: \d+)?$/;
/** Lines changed since the last commit: blame gives them an id of zeros. */
const UNCOMMITTED = /^0+$/;

/** A commit whose message blame needs: its short id, its subject, and the whole message. */
export interface CommitInfo {
  id: string;
  short: string;
  subject: string;
  message: string;
}

/** Adjacent lines the same commit last changed, 0-based, END included. */
export interface BlameRun {
  commit: string;
  start: number;
  end: number;
}

/**
 * The commit that last changed each line, from `git blame --porcelain`: index i
 * holds line i's (0-based), undefined for a line changed since the last commit.
 */
export function parseBlame(porcelain: string): Array<string | undefined> {
  const commits: Array<string | undefined> = [];
  for (const line of porcelain.split("\n")) {
    const m = COMMIT.exec(line);
    if (m) commits[Number(m[2]) - 1] = UNCOMMITTED.test(m[1]) ? undefined : m[1];
  }
  return commits;
}

/** Each run of adjacent lines the same commit last changed; lines not yet committed are in none. */
export function blameRuns(commits: Array<string | undefined>): BlameRun[] {
  const runs: BlameRun[] = [];
  commits.forEach((commit, line) => {
    const last = runs.at(-1);
    if (!commit) return;
    if (last && last.commit === commit && last.end === line - 1) last.end = line;
    else runs.push({ commit, start: line, end: line });
  });
  return runs;
}

/** The separators of the log format below: between fields, and after each commit. */
const FIELD = "\x1f";
const RECORD = "\x1e";
export const LOG_FORMAT = `--format=%H${FIELD}%h${FIELD}%s${FIELD}%B${RECORD}`;

/** Commits as `git log` prints them in LOG_FORMAT. */
export function parseCommits(out: string): CommitInfo[] {
  return out
    .split(RECORD)
    .map((record) => record.replace(/^\s+/, "").split(FIELD))
    .filter((fields) => fields.length === 4)
    .map(([id, short, subject, message]) => ({ id, short, subject, message: message.trim() }));
}

/** A lens to draw: over LINE, the decision KEY that COMMIT cites. */
export interface BlameLens {
  line: number;
  key: string;
  commit: string;
}

/**
 * The lenses over a file (P88): over each run of lines whose last commit cites
 * decisions, one per decision, unless the run, or the comment just above it,
 * cites that decision already. CITES gives the decisions a commit's message cites;
 * CITED, those the file cites, by line; COMMENT, whether a line is a comment and
 * nothing else (all false in a language whose comments are not known).
 */
export function blameLenses(
  runs: BlameRun[],
  cites: (commit: string) => string[],
  cited: Array<{ line: number; key: string }>,
  comment: (line: number) => boolean,
): BlameLens[] {
  const lenses: BlameLens[] = [];
  for (const run of runs) {
    let top = run.start;
    while (top > 0 && comment(top - 1)) top--;
    const here = new Set(cited.filter((c) => c.line >= top && c.line <= run.end).map((c) => c.key));
    for (const key of cites(run.commit)) if (!here.has(key)) lenses.push({ line: run.start, key, commit: run.commit });
  }
  return lenses;
}

/** A document's text as plain text: links as their text, the rest as written. */
const plain = (value: string) => value.replace(/\[([^\]\n]*)\]\([^)\n]*\)/g, "$1");

/**
 * What a lens says: the decision's title and status, a replaced one naming what
 * replaced it (REPLACED_BY, when a file has it).
 */
export function lensTitle(item: DocItem, replacedBy?: DocItem): string {
  const d = item.decision!;
  const by = replacedBy ? plain(replacedBy.text) : d.replacedBy && `ADR ${d.replacedBy}`;
  const status = d.replaced && by ? `replaced by ${by}` : d.replaced ? "replaced" : d.status;
  return `ADR · ${plain(item.text)} · ${status}`;
}

/** A lens's tooltip: the commit that cites the decision, by short id and subject. */
export const lensTooltip = (c: CommitInfo) => `Last changed in ${c.short}: ${c.subject}`;

/** Runs git with ARGS in CWD, INPUT on its stdin; its output, or undefined when it fails. */
function git(args: string[], cwd: string, input: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    const child = execFile("git", args, { cwd, timeout: 15_000, maxBuffer: 64 << 20 }, (err, stdout) => resolve(err ? undefined : stdout));
    child.stdin?.end(input);
  });
}

/**
 * The commit that last changed each line of FILE (relative to REPO) as TEXT has
 * it, unsaved edits included: lines changed since the last commit have none.
 * Undefined when git cannot say, for a file it does not track, say.
 */
export async function readBlame(repo: string, file: string, text: string): Promise<Array<string | undefined> | undefined> {
  const out = await git(["blame", "--porcelain", "--contents", "-", "--", file], repo, text);
  return out === undefined ? undefined : parseBlame(out);
}

/** The messages of the commits IDS name, in REPO; those git cannot find are left out. */
export async function readCommits(repo: string, ids: string[]): Promise<CommitInfo[]> {
  if (!ids.length) return [];
  const out = await git(["log", "--no-walk=unsorted", "--ignore-missing", "--stdin", LOG_FORMAT], repo, ids.join("\n") + "\n");
  return out === undefined ? [] : parseCommits(out);
}
