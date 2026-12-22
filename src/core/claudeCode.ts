// The Claude Code the panel runs: the one installed on the user's machine, not a copy
// shipped with the extension. The Agent SDK talks to it as to the version it was built
// for, so an older one, or one of another major version, is refused with what to do.
import { execFile } from "node:child_process";
import { accessSync, constants, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";

export type ClaudeCode = { path: string; version: string } | { error: string };

/** Where the installers put `claude` when its folder is not on the extension host's PATH. */
const USUAL_PLACES = [".local/bin/claude", ".claude/local/claude", ".npm-global/bin/claude"].map((p) => join(homedir(), p)).concat("/opt/homebrew/bin/claude", "/usr/local/bin/claude");

const executable = (path: string): boolean => {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
};

/** The `claude` to run: SETTING when given, else the first on PATH, else one where the installers put it. */
export function findClaude(setting: string | undefined, path = process.env.PATH ?? ""): string | undefined {
  if (setting) return setting;
  const onPath = path.split(delimiter).filter(Boolean).map((dir) => join(dir, "claude"));
  return [...onPath, ...USUAL_PLACES].find(executable);
}

/** The version `claude --version` prints, as `2.1.318 (Claude Code)`. */
export function parseVersion(output: string): string | undefined {
  return output.match(/(\d+\.\d+\.\d+)/)?.[1];
}

const parts = (version: string): number[] => version.split(".").map(Number);

/** Why INSTALLED cannot serve an SDK built for NEEDED, or undefined when it can: the same major version, and not older. */
export function incompatibility(installed: string, needed: string): string | undefined {
  const [a, b] = [parts(installed), parts(needed)];
  if (a[0] !== b[0]) return `Claude Code ${installed} is installed, and HITM works with Claude Code ${b[0]}.x from ${needed}`;
  for (let i = 1; i < 3; i++) {
    if (a[i] > b[i]) return undefined;
    if (a[i] < b[i]) return `Claude Code ${installed} is installed, and HITM needs ${needed} or later: run \`claude update\``;
  }
  return undefined;
}

/** The Claude Code version the bundled Agent SDK was built for, from its manifest; undefined outside a build. */
function neededVersion(): string | undefined {
  if (typeof __filename !== "string") return undefined;
  try {
    const sdk = dirname(createRequire(__filename).resolve("@anthropic-ai/claude-agent-sdk"));
    return JSON.parse(readFileSync(join(sdk, "manifest.json"), "utf8")).version;
  } catch {
    return undefined;
  }
}

const versionOf = (path: string): Promise<string | undefined> =>
  new Promise((resolve) => execFile(path, ["--version"], { timeout: 15_000 }, (err, stdout) => resolve(err ? undefined : parseVersion(stdout))));

let setting: string | undefined;
let found: Promise<ClaudeCode> | undefined;

/** Sets the `hitm.claudePath` setting; the next check looks again. */
export function setClaudePath(path: string | undefined): void {
  setting = path || undefined;
  found = undefined;
}

/**
 * The installed Claude Code, or why it cannot be used. A usable one is kept for the
 * window; a failure is not, so installing or updating Claude Code needs no reload.
 */
export function claudeCode(): Promise<ClaudeCode> {
  found ??= check().then((result) => {
    if ("error" in result) found = undefined;
    return result;
  });
  return found;
}

async function check(): Promise<ClaudeCode> {
  const path = findClaude(setting);
  if (!path) return { error: "Claude Code was not found on PATH: install it from https://code.claude.com, or set hitm.claudePath to the claude to run" };
  const version = await versionOf(path);
  if (!version) return { error: `${path} did not say its version: is it Claude Code? Set hitm.claudePath to the claude to run` };
  const needed = neededVersion();
  const why = needed && incompatibility(version, needed);
  return why ? { error: why } : { path, version };
}
