// Skills typed in a side discussion whose text has a shell step (`!`cmd`` or a
// "```!" block). Claude Code runs those steps before Claude reads the skill, but in
// permission mode "default" it cannot check them and the skill fails. The side
// panel expands such a skill itself: it runs each step, puts the output in its
// place, and sends Claude the text. `/dec` and `/terms` are handled in
// commands.ts instead. Free of VS Code, so tests run in Node.

import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export interface TypedSkill {
  name: string;
  args: string;
}

/** `/cb 3`, `/ntg:ntg on`; the name before any arguments. */
export function parseSlash(text: string): TypedSkill | undefined {
  const m = /^\/([\w.-]+(?::[\w.-]+)?)(?:\s+([\s\S]*))?$/.exec(text.trim());
  return m ? { name: m[1], args: (m[2] ?? "").trim() } : undefined;
}

/**
 * Where a skill or command of this name lives, in the order Claude Code prefers:
 * personal before project. `cb:cb` is `cb`; other `plugin:skill` names are not looked up.
 */
export function skillPaths(name: string, cwd: string, home = homedir()): string[] {
  const [first, second] = name.split(":");
  if (second !== undefined && second !== first) return [];
  return [
    join(home, ".claude", "skills", first, "SKILL.md"),
    join(cwd, ".claude", "skills", first, "SKILL.md"),
    join(home, ".claude", "commands", `${first}.md`),
    join(cwd, ".claude", "commands", `${first}.md`),
  ];
}

const FENCED = /^```!\n([\s\S]*?)\n```$/gm;
const INLINE = /(^|[ \t])!`([^`\n]+)`/gm;

export function hasShellStep(body: string): boolean {
  return new RegExp(FENCED.source, "m").test(body) || new RegExp(INLINE.source, "m").test(body);
}

/** The skill's text without its frontmatter, with the arguments and paths Claude Code fills in. */
export function fillSkill(text: string, args: string, skillDir: string, sessionId: string): string {
  let body = text.replace(/^---\n[\s\S]*?\n---\n/, "");
  const takesArgs = body.includes("$ARGUMENTS");
  body = body
    .replaceAll("$ARGUMENTS", args)
    .replaceAll("${CLAUDE_SKILL_DIR}", skillDir)
    .replaceAll("${CLAUDE_SESSION_ID}", sessionId);
  if (args && !takesArgs) body += `\n\nARGUMENTS: ${args}`;
  return body.trim();
}

/** Runs each shell step in order and puts its output where the step was. */
export async function expandShellSteps(body: string, run: (command: string) => Promise<string>): Promise<string> {
  const steps: { start: number; end: number; command: string; fenced: boolean; lead: string }[] = [];
  for (const m of body.matchAll(FENCED)) steps.push({ start: m.index, end: m.index + m[0].length, command: m[1], fenced: true, lead: "" });
  for (const m of body.matchAll(INLINE)) steps.push({ start: m.index, end: m.index + m[0].length, command: m[2], fenced: false, lead: m[1] });
  // An inline step inside a fenced one belongs to the fenced one.
  const outer = steps
    .sort((a, b) => a.start - b.start)
    .filter((s, _, all) => !all.some((o) => o !== s && o.fenced && o.start <= s.start && s.end <= o.end));
  let out = "";
  let at = 0;
  for (const s of outer) {
    const output = await run(s.command);
    out += body.slice(at, s.start) + (s.fenced ? "```text\n" + output + "\n```" : s.lead + output);
    at = s.end;
  }
  return out + body.slice(at);
}

/** Runs one step with bash in the project folder, output and errors together. */
export function runShellStep(command: string, cwd: string, sessionId: string): Promise<string> {
  return new Promise((resolve) => {
    const env = { ...process.env, CLAUDE_CODE_SESSION_ID: sessionId };
    execFile("bash", ["-c", command], { cwd, env, timeout: 60_000, maxBuffer: 1 << 20 }, (err, stdout, stderr) => {
      const out = (stdout + stderr).trimEnd();
      resolve(err && !out ? `(the shell step failed: ${err.message})` : out);
    });
  });
}

function readFirst(paths: string[]): { path: string; text: string } | undefined {
  for (const path of paths) {
    try {
      return { path, text: readFileSync(path, "utf8") };
    } catch {
      // Not here; try the next place.
    }
  }
  return undefined;
}

/**
 * The text to send Claude for a typed skill with a shell step, its steps already
 * run; undefined for anything else, which goes to Claude as typed.
 */
export async function expandTypedSkill(text: string, cwd: string, sessionId: string): Promise<string | undefined> {
  const typed = parseSlash(text);
  const found = typed && readFirst(skillPaths(typed.name, cwd));
  if (!typed || !found) return undefined;
  const body = fillSkill(found.text, typed.args, dirname(found.path), sessionId);
  if (!hasShellStep(body)) return undefined;
  return expandShellSteps(body, (command) => runShellStep(command, cwd, sessionId));
}
