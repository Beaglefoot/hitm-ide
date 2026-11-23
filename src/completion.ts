// What Claude Code offers in a project folder: the skills and commands `/`
// completes in the composer, and the models the top bar switches between. Kept per
// folder for a minute so typing `/` does not start a Claude Code process each time.

import type { ModelInfo } from "@anthropic-ai/claude-agent-sdk";
import { commandList, type CommandInfo } from "./core/complete.ts";
import { offered } from "./core/session.ts";
import { log } from "./panel.ts";

const TTL_MS = 60_000;
const cache = new Map<string, { at: number; list: Promise<{ commands: CommandInfo[]; models: ModelInfo[] }> }>();

function offeredIn(cwd: string) {
  const hit = cache.get(cwd);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.list;
  const list = offered(cwd).then(
    (o) => ({ commands: commandList(o.commands), models: o.models }),
    (err) => {
      log(`asking Claude Code what it offers failed: ${(err as Error).message ?? err}`);
      cache.delete(cwd);
      return { commands: commandList([]), models: [] };
    },
  );
  cache.set(cwd, { at: Date.now(), list });
  return list;
}

/** The `/` list for a folder: Claude Code's, or only the panel's own if Claude Code cannot be asked. */
export const commandsFor = (cwd: string): Promise<CommandInfo[]> => offeredIn(cwd).then((o) => o.commands);

/** The models Claude Code offers in a folder; empty if it cannot be asked. */
export const modelsFor = (cwd: string): Promise<ModelInfo[]> => offeredIn(cwd).then((o) => o.models);
