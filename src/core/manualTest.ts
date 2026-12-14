// What a manual test opens in the development window (P95): the manual-test skill
// writes it to .claude/manual-test.json before it starts the window, and a
// development build of HITM opens it there. Kept out of git.
// Free of VS Code, so tests run in Node.

import { isAbsolute, join } from "node:path";

/** The setup, in the project; the window reloads when it changes. */
export const SETUP_FILE = ".claude/manual-test.json";
/** The running window's extension host, by its process id, so the skill knows whether to start one. */
export const WINDOW_FILE = ".claude/manual-test.window";

/** A file to open, absolute, at a 1-based line and column. */
export interface SetupFile {
  path: string;
  line: number;
  column: number;
}

/** A session to open read-only, at a message when one is named (a transcript uuid). */
export interface SetupSession {
  id: string;
  message?: string;
}

export interface Setup {
  files: SetupFile[];
  sessions: SetupSession[];
  /** The test is over: the window closes. */
  close: boolean;
}

const count = (n: unknown) => (typeof n === "number" && Number.isInteger(n) && n >= 1 ? n : 1);

/**
 * The setup in TEXT, its file paths resolved against ROOT, the project; entries
 * that are not what they should be are left out. Undefined when TEXT is not a
 * JSON object.
 */
export function parseSetup(text: string, root: string): Setup | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const { files, sessions, close } = raw as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? (v as unknown[]) : []);
  return {
    files: list(files).flatMap((f): SetupFile[] => {
      const { path, line, column } = (typeof f === "string" ? { path: f } : (f ?? {})) as Record<string, unknown>;
      if (typeof path !== "string" || !path) return [];
      return [{ path: isAbsolute(path) ? path : join(root, path), line: count(line), column: count(column) }];
    }),
    sessions: list(sessions).flatMap((s): SetupSession[] => {
      const { id, message } = (typeof s === "string" ? { id: s } : (s ?? {})) as Record<string, unknown>;
      if (typeof id !== "string" || !id) return [];
      return [typeof message === "string" && message ? { id, message } : { id }];
    }),
    close: close === true,
  };
}
