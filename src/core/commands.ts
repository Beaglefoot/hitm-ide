// `/dec` and `/terms` typed in a panel. The panel runs them itself, the way their
// skills would, but against the main session's ledger: a skill's own shell step
// runs under the side session's id, and fails outright in permission mode
// "default" (its heredoc cannot be checked). Only `sync` and `scan` need Claude.
// Free of VS Code, so tests run in Node.

import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { delimiter, join } from "node:path";

export type Tool = "dec" | "places" | "terms";

export interface Command {
  tool: Tool;
  args: string;
}

/**
 * `/dec 15 agree`, `/terms`, `/hitm:dec n` as the hitm plugin the panel loads names its
 * skills, or `/dec:dec n` as the plugins of each tool named them; anything else is not ours.
 */
export function parseCommand(text: string): Command | undefined {
  const m = /^\/(?:hitm:(dec|terms)|(dec|terms)(?::\2)?)(?:\s+([\s\S]*))?$/.exec(text.trim());
  return m ? { tool: (m[1] ?? m[2]) as Tool, args: (m[3] ?? "").trim() } : undefined;
}

/**
 * `/clear`, or Claude Code's other names for it, `/reset` and `/new`: the panel
 * starts a new conversation, as New conversation does, rather than send it to Claude.
 */
export function isNewConversation(text: string): boolean {
  return /^\/(?:clear|reset|new)$/.test(text.trim());
}

/** `/resume`: the panel opens its own session picker, since a terminal resuming the panel's session would run it twice. */
export function isResume(text: string): boolean {
  return /^\/resume(?:\s|$)/.test(text.trim());
}

/**
 * The command, such as `/mcp`, when Claude Code's answer to it says it shows it only
 * in its terminal UI: "/help isn't available in this environment.", or "… Use `/mcp`
 * in the terminal for details." Read from the answer, so commands Claude Code adds or
 * changes are handled without a list here.
 */
export function terminalOnly(answer: string): string | undefined {
  if (!/isn't available in this environment|in the terminal for details/.test(answer)) return undefined;
  return /(?:^|[\s`])(\/[\w:-]+)/.exec(answer)?.[1];
}

/** The line the user typed for COMMAND, the last of ENTRIES' commands that starts with it, or the command alone. */
export function typedCommand(command: string, entries: Array<{ kind: string; text: string }>): string {
  const typed = entries.findLast((e) => e.kind === "command" && e.text.split(/\s+/)[0] === command);
  return typed?.text ?? command;
}

/** `/dec promote N` without a title: Claude writes the ADR, then runs it with one. */
export function isPromote(c: Command): boolean {
  const words = c.args.split(/\s+/);
  return c.tool === "dec" && words[0] === "promote" && !words.includes("-t") && !words.includes("--title");
}

/** `sync` and `scan` ask Claude to go through the conversation or documents, and `promote` to write an ADR. */
export function needsClaude(c: Command): boolean {
  const first = c.args.split(/\s+/)[0];
  return first === "sync" || isPromote(c) || (c.tool === "terms" && first === "scan");
}

/**
 * `dist/bin`, the tools the extension ships, which `build.mjs` puts beside the bundles
 * that run them (the extension's and the terms server's). Undefined where the source
 * runs unbundled, as in tests.
 */
export const bundledBin: string | undefined = typeof __dirname === "string" ? join(__dirname, "bin") : undefined;

/**
 * `dist/plugin`, the hitm plugin over `tools/` that `build.mjs` copies beside the
 * bundles: its skills and hooks, which the panel loads into its own sessions only.
 * Undefined where the source runs unbundled, as in tests.
 */
export const bundledPlugin: string | undefined = typeof __dirname === "string" ? join(__dirname, "plugin") : undefined;

/**
 * The tool to run: always the one the extension ships, even when the user has another, so
 * the terms server and the tool it asks are the same version, and the ledger and ADR index
 * are written in the shape the extension reads. Where the source runs unbundled, as in
 * tests, its name on PATH.
 */
export function binary(tool: Tool): string {
  // ADR 20261216-143749 (amended): `terms` is always the copy the extension ships.
  // ADR 20261217-115717: so is `dec`, whose ledger and index the extension reads.
  if (bundledBin) return join(bundledBin, tool);
  // ADR 20261217-102448: nothing is linked into the home folder, so none is looked for there.
  return tool;
}

/** PATH with the extension's own tools first, for the processes Claude runs in. */
export function pathWithBundled(path = process.env.PATH ?? ""): string {
  return bundledBin ? [bundledBin, path].filter(Boolean).join(delimiter) : path;
}

/** Runs the tool as its skill does: arguments on stdin, output and errors together. */
export function runCommand(c: Command, cwd: string, sessionId: string): Promise<string> {
  return new Promise((resolve) => {
    const env = { ...process.env, CLAUDE_CODE_SESSION_ID: sessionId };
    const child = execFile(binary(c.tool), ["--stdin"], { cwd, env, timeout: 15_000 }, (err, stdout, stderr) => {
      const out = (stdout + stderr).trimEnd();
      if (err && !out) resolve(`${c.tool} failed: ${err.message}`);
      else resolve(out);
    });
    child.stdin?.end(c.args + "\n");
  });
}

/** The skill's text with its shell step replaced by the output, as Claude Code would expand it. */
export function expandSkill(skill: string, c: Command, output: string): string {
  const body = skill.replace(/^---\n[\s\S]*?\n---\n/, "");
  return body
    .replace(/```!\n[\s\S]*?\n```/, () => "```text\n" + output + "\n```")
    .replaceAll("$ARGUMENTS", c.args)
    .trim();
}

/** The skill the panel expands for `sync` and `scan`, from the plugin the extension ships. */
export function readSkill(tool: Tool): string | undefined {
  if (!bundledPlugin) return undefined;
  try {
    return readFileSync(join(bundledPlugin, "skills", tool, "SKILL.md"), "utf8");
  } catch {
    return undefined;
  }
}

/** What Claude is told, with its next message, about a command it did not see run. */
export function commandNote(c: Command, output: string): string {
  const shown = output.length > 2000 ? output.slice(0, 2000) + "\n…" : output;
  return `(In the panel, the user ran \`/${c.tool}${c.args ? " " + c.args : ""}\`. Output:)\n\`\`\`text\n${shown}\n\`\`\``;
}

export interface Handled {
  output: string;
  /** What to send Claude now: the expanded skill, for `sync` and `scan`. */
  prompt?: string;
  /** What to tell Claude with the next message, when nothing goes now. */
  note?: string;
}

/** Runs a command for the session whose ledger it should touch, and says what Claude gets. */
export async function handleCommand(c: Command, cwd: string, sessionId: string): Promise<Handled> {
  const output = await runCommand(c, cwd, sessionId);
  if (!needsClaude(c)) return { output, note: commandNote(c, output) };
  const skill = readSkill(c.tool);
  return { output, prompt: skill ? expandSkill(skill, c, output) : `/${c.tool} ${c.args}` };
}
