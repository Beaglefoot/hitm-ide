// The origin archive (P43): a copy of each transcript a term, a decision, an ADR or
// a ticket names as its origin, so Go to origin still opens it once Claude Code has
// cleaned the original up (`cleanupPeriodDays`, 30 days by default).

import { copyFile, readdir, readFile, rename, stat, unlink, utimes, mkdir, access } from "node:fs/promises";
import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import type { SDKSessionInfo, SessionMessage, SessionStore } from "@anthropic-ai/claude-agent-sdk";
import { parseDecision, DECISIONS_DIR } from "./documents.ts";
import { loadSdk } from "./session.ts";
import { parseDecisions, parseTerms } from "./snapshot.ts";
import { parseRecord } from "./tickets.ts";

/** Where Claude Code keeps its files: `CLAUDE_CONFIG_DIR`, else `~/.claude`. */
export const claudeDir = (): string => process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude");

/** A folder's name under Claude Code's `projects/`, as Claude Code spells it: from its real path, links resolved. */
function projectName(cwd: string): string {
  let real = cwd;
  try {
    real = realpathSync(cwd);
  } catch {
    // A folder that is gone keeps the name it was given.
  }
  return real.replace(/[^a-zA-Z0-9]/g, "-");
}

/** The folder Claude Code keeps the project's transcripts in. */
export const transcriptsDir = (cwd: string): string => join(claudeDir(), "projects", projectName(cwd));

/**
 * ADR 20261218-120827: the archive is `~/.claude/hitm/transcripts/<project>/`,
 * outside VS Code's storage, so `terms` and other editors can read it too.
 */
export const archiveDir = (cwd: string): string => join(claudeDir(), "hitm", "transcripts", projectName(cwd));

/** A whole session id: 36 characters, as Claude Code names its transcripts. */
export const WHOLE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const exists = (path: string) => access(path).then(() => true, () => false);

/** The file Claude Code keeps a session's transcript in: under the folder's own directory, else any project's. */
export async function liveTranscript(sessionId: string, cwd: string): Promise<string | undefined> {
  const projects = join(claudeDir(), "projects");
  const name = `${sessionId}.jsonl`;
  const own = join(projects, projectName(cwd), name);
  if (await exists(own)) return own;
  for (const dir of await readdir(projects).catch(() => [] as string[])) {
    const path = join(projects, dir, name);
    if (await exists(path)) return path;
  }
  return undefined;
}

/** The archived copy of a session's transcript, when there is one. */
export async function archivedTranscript(sessionId: string, cwd: string): Promise<string | undefined> {
  const path = join(archiveDir(cwd), `${sessionId}.jsonl`);
  return (await exists(path)) ? path : undefined;
}

/** A session's transcript: Claude Code's own, else the archived copy. */
export async function transcriptFile(sessionId: string, cwd: string): Promise<string | undefined> {
  return (await liveTranscript(sessionId, cwd)) ?? (await archivedTranscript(sessionId, cwd));
}

/** The session ids in a folder of transcripts. */
async function sessionsIn(dir: string): Promise<string[]> {
  const names = await readdir(dir).catch(() => [] as string[]);
  return names.filter((n) => n.endsWith(".jsonl")).map((n) => n.slice(0, -".jsonl".length)).filter((id) => WHOLE_ID.test(id));
}

/** The sessions only the archive has: Claude Code cleaned up their transcripts. */
export async function archivedOnly(cwd: string): Promise<string[]> {
  const live = new Set(await sessionsIn(transcriptsDir(cwd)));
  return (await sessionsIn(archiveDir(cwd))).filter((id) => !live.has(id));
}

/** The files the origins are read from. */
export interface OriginSources {
  /** The term list (`terms path`). */
  terms: string;
  /** The folder of the session ledgers (`dec path`'s folder). */
  ledgers: string;
  /** The folder of ticket records. */
  tickets: string;
}

/**
 * ADR 20261218-120829: the sessions named as an origin, whole or by their first
 * characters as an old ADR names them: the term list's entries, every ADR (replaced ones too) and each of its amendments, the ledgers' decided rows (by their
 * origin, else the ledger's own session) and each ticket's first citation.
 * COMPLETE is false when a file could not be read, so nothing is deleted on its say.
 */
export async function originSessions(cwd: string, from: OriginSources): Promise<{ ids: Set<string>; complete: boolean }> {
  const ids = new Set<string>();
  let complete = true;
  const read = async (path: string): Promise<string | undefined> => {
    try {
      return await readFile(path, "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") complete = false;
      return undefined;
    }
  };
  const list = async (dir: string): Promise<string[]> => {
    try {
      return await readdir(dir);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") complete = false;
      return [];
    }
  };
  const json = (text: string | undefined): unknown => {
    if (text === undefined) return undefined;
    try {
      return JSON.parse(text);
    } catch {
      // A file written as it was read: the next change reads it again.
      complete = false;
      return undefined;
    }
  };

  const terms = json(await read(from.terms));
  if (terms) for (const t of parseTerms(terms)) if (t.origin?.session) ids.add(t.origin.session);

  for (const name of await list(from.ledgers)) {
    if (!name.endsWith(".json")) continue;
    const ledger = json(await read(join(from.ledgers, name))) as { session?: unknown } | undefined;
    if (!ledger) continue;
    const own = typeof ledger.session === "string" && ledger.session ? ledger.session : basename(name, ".json");
    for (const d of parseDecisions(ledger)) {
      if (d.status === "open") continue;
      ids.add(d.origin?.session ?? own);
    }
  }

  for (const name of await list(join(cwd, DECISIONS_DIR))) {
    if (!/\.(?:md|markdown)$/i.test(name)) continue;
    const file = `${DECISIONS_DIR}${name}`;
    const text = await read(join(cwd, file));
    const decision = text === undefined ? undefined : parseDecision(file, join(cwd, file), text)?.decision;
    if (decision?.origin?.session) ids.add(decision.origin.session);
    // ADR 20261218-120829: an amendment's origin keeps its transcript, as the ADR's own does.
    for (const o of decision?.amendments ?? []) ids.add(o.session);
  }

  for (const name of await list(from.tickets)) {
    if (!name.endsWith(".md")) continue;
    const text = await read(join(from.tickets, name));
    const first = text === undefined ? undefined : parseRecord(text)?.cited[0];
    if (first?.session) ids.add(first.session);
  }
  return { ids, complete };
}

/** What a sync of the archive did. */
export interface Synced {
  /** Sessions copied, for the first time or again. */
  copied: string[];
  /** Sessions whose copy was deleted, as nothing names them any more. */
  removed: string[];
}

/**
 * ADR 20261217-192308: a transcript named as an origin is copied into the archive,
 * so cleanup does not break the origin's link. ADR 20261218-120828: it is copied
 * again whenever Claude Code's is newer than the copy, keeping its dates.
 * ADR 20261218-120831: a copy is deleted only when nothing names its session any
 * more, and only after a read of every source.
 */
export async function syncArchive(cwd: string, origins: { ids: Set<string>; complete: boolean }): Promise<Synced> {
  const dir = archiveDir(cwd);
  const archived = await sessionsIn(dir);
  const live = await sessionsIn(transcriptsDir(cwd));
  const known = [...new Set([...archived, ...live])];
  const keep = new Set<string>();
  for (const id of origins.ids) {
    if (WHOLE_ID.test(id)) keep.add(id);
    else {
      // An old ADR's first characters: the session they name, here or in the archive.
      const found = known.filter((k) => k.startsWith(id));
      if (found.length === 1) keep.add(found[0]);
    }
  }
  const copied: string[] = [];
  for (const id of keep) {
    const source = await liveTranscript(id, cwd);
    if (!source) continue;
    const target = join(dir, `${id}.jsonl`);
    const [s, t] = await Promise.all([stat(source), stat(target).catch(() => undefined)]);
    // In whole milliseconds: utimes sets the copy's dates no finer, and APFS keeps them finer.
    if (t && Math.floor(t.mtimeMs) >= Math.floor(s.mtimeMs) && t.size === s.size) continue;
    await mkdir(dir, { recursive: true });
    // Copied aside and moved in, so a reader never sees half a file.
    const part = `${target}.part`;
    await copyFile(source, part);
    await utimes(part, s.atime, s.mtime);
    await rename(part, target);
    copied.push(id);
  }
  const removed: string[] = [];
  if (origins.complete) {
    for (const id of archived) {
      if (keep.has(id)) continue;
      await unlink(join(dir, `${id}.jsonl`)).catch(() => undefined);
      removed.push(id);
    }
  }
  return { copied, removed };
}

/**
 * ADR 20261216-144052 (amended): puts an archived transcript back where Claude Code looks for
 * it, with its dates, so Continue resumes a session only the archive has rather than
 * forking it. False when there is no copy.
 */
export async function restoreTranscript(sessionId: string, cwd: string): Promise<boolean> {
  if (await liveTranscript(sessionId, cwd)) return true;
  const copy = await archivedTranscript(sessionId, cwd);
  if (!copy) return false;
  const dir = transcriptsDir(cwd);
  await mkdir(dir, { recursive: true });
  const target = join(dir, `${sessionId}.jsonl`);
  await copyFile(copy, target);
  // Its own times, so Continue does not take it for a session a terminal has open.
  const { atime, mtime } = await stat(copy);
  await utimes(target, atime, mtime);
  return true;
}

/**
 * The archive as a read-only session store, so the Agent SDK reads an archived
 * transcript as it reads Claude Code's own: `getSessionMessages`, `getSessionInfo`
 * and `listSessions` take it as `sessionStore`.
 */
export function archiveStore(cwd: string): SessionStore {
  const dir = archiveDir(cwd);
  return {
    async append() {
      throw new Error("The origin archive is read-only.");
    },
    async load(key) {
      if (key.subpath) return null;
      let text: string;
      try {
        text = await readFile(join(dir, `${key.sessionId}.jsonl`), "utf8");
      } catch {
        return null;
      }
      return text.split("\n").flatMap((line) => {
        if (!line.trim()) return [];
        try {
          return [JSON.parse(line)];
        } catch {
          return [];
        }
      });
    },
    async listSessions() {
      const ids = await sessionsIn(dir);
      return Promise.all(ids.map(async (sessionId) => ({ sessionId, mtime: Math.floor((await stat(join(dir, `${sessionId}.jsonl`))).mtimeMs) })));
    },
  };
}

/** A session's messages as the Agent SDK reads them: from Claude Code's transcript, else the archived copy. */
export async function sessionMessages(sessionId: string, cwd: string): Promise<SessionMessage[]> {
  const { getSessionMessages } = await loadSdk();
  const live = await getSessionMessages(sessionId, { dir: cwd }).catch(() => [] as SessionMessage[]);
  if (live.length || !(await archivedTranscript(sessionId, cwd))) return live;
  return getSessionMessages(sessionId, { dir: cwd, sessionStore: archiveStore(cwd) }).catch(() => [] as SessionMessage[]);
}

/** A session's title and times, from Claude Code's transcript, else the archived copy. */
export async function sessionInfo(sessionId: string, cwd: string): Promise<SDKSessionInfo | undefined> {
  const { getSessionInfo } = await loadSdk();
  const live = await getSessionInfo(sessionId, { dir: cwd }).catch(() => undefined);
  if (live || !(await archivedTranscript(sessionId, cwd))) return live;
  return getSessionInfo(sessionId, { dir: cwd, sessionStore: archiveStore(cwd) }).catch(() => undefined);
}
