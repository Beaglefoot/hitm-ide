// The ticket records on disk: one markdown file per ticket in <project>/.claude/tickets/,
// local and never committed (the folder holds its own .gitignore). Free of VS Code.

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, watch, writeFileSync, type FSWatcher } from "node:fs";
import { join } from "node:path";
import { formatRecord, KEY, parseRecord, type TicketRecord } from "./tickets.ts";

/** Creates the folder, with a .gitignore that keeps every record out of git. */
export function ensureTicketDir(dir: string): void {
  mkdirSync(dir, { recursive: true });
  const ignore = join(dir, ".gitignore");
  if (!existsSync(ignore)) writeFileSync(ignore, "# Local ticket records written by HITM; never committed.\n*\n");
}

export function readRecords(dir: string): Map<string, TicketRecord> {
  const records = new Map<string, TicketRecord>();
  let names: string[] = [];
  try {
    names = readdirSync(dir);
  } catch {
    return records;
  }
  for (const name of names) {
    if (!name.endsWith(".md") || !KEY.test(name.slice(0, -3))) continue;
    try {
      const r = parseRecord(readFileSync(join(dir, name), "utf8"));
      if (r) records.set(r.key, r);
    } catch {
      // A file being replaced or edited by hand; the next change reads it again.
    }
  }
  return records;
}

/** Writes one record; replaces the file by rename, so a reader never sees half of it. */
export function writeRecord(dir: string, r: TicketRecord): void {
  ensureTicketDir(dir);
  const path = join(dir, `${r.key}.md`);
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, formatRecord(r));
  renameSync(tmp, path);
}

/** Calls back, at most every 300 ms, when files in the folder change. Returns a stop function. */
export function watchRecords(dir: string, onChange: () => void): () => void {
  ensureTicketDir(dir);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let watcher: FSWatcher | undefined;
  try {
    watcher = watch(dir, (_event, name) => {
      if (name && !String(name).endsWith(".md")) return;
      clearTimeout(timer);
      timer = setTimeout(onChange, 300);
    });
  } catch {
    // No watching on this file system; records still update from this window's own writes.
  }
  return () => {
    clearTimeout(timer);
    watcher?.close();
  };
}
