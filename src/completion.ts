// The skills and commands `/` completes in the composer, kept per project folder
// for a minute so typing `/` does not start a Claude Code process each time.

import { commandList, type CommandInfo } from "./core/complete.ts";
import { listCommands } from "./core/session.ts";
import { log } from "./panel.ts";

const TTL_MS = 60_000;
const cache = new Map<string, { at: number; list: Promise<CommandInfo[]> }>();

/** The `/` list for a folder: Claude Code's, or only the panel's own if Claude Code cannot be asked. */
export function commandsFor(cwd: string): Promise<CommandInfo[]> {
  const hit = cache.get(cwd);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.list;
  const list = listCommands(cwd).then(
    (cmds) => commandList(cmds),
    (err) => {
      log(`listing commands failed: ${(err as Error).message ?? err}`);
      cache.delete(cwd);
      return commandList([]);
    },
  );
  cache.set(cwd, { at: Date.now(), list });
  return list;
}
