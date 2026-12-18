// Keeps the origin archive (P43) in step for the window's project: a sync when the
// window opens, and again when the term list, a ledger, an ADR or a ticket record
// changes. The work is in core/originArchive.ts.

import { unwatchFile, watchFile } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import type * as vscode from "vscode";
import { DECISIONS_DIR } from "./core/documents.ts";
import { watchFiles } from "./core/documentStore.ts";
import { originSessions, syncArchive, type OriginSources } from "./core/originArchive.ts";
import { locate } from "./core/snapshot.ts";

type Log = (line: string) => void;

/** How long the sources stay quiet before a sync: a ledger is written several times a turn. */
const QUIET_MS = 2000;

/**
 * ADR 20261218-120828: the archive is synced when the window opens and a moment
 * after a file holding origins changes. Starts syncing CWD's archive; the returned
 * disposable stops it.
 */
export function startOriginArchive(cwd: string, log: Log): vscode.Disposable {
  let stopped = false;
  let running: Promise<void> | undefined;
  let again = false;
  let stop = () => {};
  let sources: OriginSources | undefined;

  const sync = async (): Promise<void> => {
    if (stopped || !sources) return;
    if (running) {
      again = true;
      return;
    }
    running = (async () => {
      try {
        const done = await syncArchive(cwd, await originSessions(cwd, sources!));
        if (done.copied.length || done.removed.length) {
          log(`origin archive: copied ${done.copied.length} transcript(s), removed ${done.removed.length}`);
        }
      } catch (err) {
        log(`origin archive: ${(err as Error).message}`);
      }
    })();
    await running;
    running = undefined;
    if (again && !stopped) {
      again = false;
      await sync();
    }
  };

  void (async () => {
    const where = await locate(cwd, "");
    if (stopped) return;
    const ledgers = dirname(where.decisions);
    // Ticket records sit beside the ledgers: <project>/.claude/tickets/.
    sources = { terms: where.terms, ledgers, tickets: join(dirname(ledgers), "tickets") };
    const watched = [ledgers, sources.tickets, join(cwd, DECISIONS_DIR)].map((dir) => relative(cwd, dir) + sep);
    const stopFiles = watchFiles(cwd, () => void sync(), (file) => watched.some((dir) => file.startsWith(dir)), QUIET_MS);
    const onList = () => void sync();
    watchFile(where.terms, { interval: 1000 }, onList);
    stop = () => {
      stopFiles();
      unwatchFile(where.terms, onList);
    };
    await sync();
  })();

  return {
    dispose: () => {
      stopped = true;
      stop();
    },
  };
}
