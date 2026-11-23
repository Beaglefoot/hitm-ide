import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expandShellSteps, expandTypedSkill, fillSkill, hasShellStep, parseSlash, skillPaths } from "../src/core/skills.ts";

test("a typed slash command splits into name and arguments", () => {
  assert.deepEqual(parseSlash(" /cb 3 \n"), { name: "cb", args: "3" });
  assert.deepEqual(parseSlash("/ntg:ntg on"), { name: "ntg:ntg", args: "on" });
  assert.deepEqual(parseSlash("/brief"), { name: "brief", args: "" });
  assert.equal(parseSlash("see /cb"), undefined);
});

test("skills are looked up personal first, then project; other plugins' skills are not", () => {
  assert.deepEqual(skillPaths("cb:cb", "/p", "/h"), [
    "/h/.claude/skills/cb/SKILL.md",
    "/p/.claude/skills/cb/SKILL.md",
    "/h/.claude/commands/cb.md",
    "/p/.claude/commands/cb.md",
  ]);
  assert.deepEqual(skillPaths("commit-commands:commit", "/p", "/h"), []);
});

test("shell steps are inline after a space or a fenced block, not a bang inside code", () => {
  assert.equal(hasShellStep("Ran:\n\n!`cb 3 2>&1`\n"), true);
  assert.equal(hasShellStep("Ran:\n\n```!\ndec --stdin\n```\n"), true);
  assert.equal(hasShellStep("Mark it `fix!` or `behavior!` when it breaks."), false);
});

test("a skill is filled in as Claude Code would: arguments, its folder, the session", () => {
  const skill = "---\nname: cb\n---\n\n# cb\n\n!`${CLAUDE_SKILL_DIR}/run $ARGUMENTS --s ${CLAUDE_SESSION_ID}`\n";
  assert.equal(fillSkill(skill, "3", "/h/skills/cb", "s1"), "# cb\n\n!`/h/skills/cb/run 3 --s s1`");
  assert.equal(fillSkill("# x\n\n!`x`", "on", "/d", "s"), "# x\n\n!`x`\n\nARGUMENTS: on");
});

test("each step's output takes its place, in order", async () => {
  const ran: string[] = [];
  const run = async (c: string) => (ran.push(c), `out of ${c}`);
  const body = "A !`one`\n\n```!\ntwo !`not-a-step`\n```\n\nB";
  assert.equal(await expandShellSteps(body, run), "A out of one\n\n```text\nout of two !`not-a-step`\n```\n\nB");
  assert.deepEqual(ran, ["one", "two !`not-a-step`"]);
});

test("a typed skill with a shell step comes back expanded; one without, or unknown, does not", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "hitm-skills-"));
  const dir = (name: string) => {
    const d = join(cwd, ".claude", "skills", name);
    mkdirSync(d, { recursive: true });
    return d;
  };
  writeFileSync(join(dir("zzhitm-echo"), "SKILL.md"), "---\nname: zzhitm-echo\n---\n\nSaid: !`echo $ARGUMENTS`\n");
  writeFileSync(join(dir("zzhitm-plain"), "SKILL.md"), "---\nname: zzhitm-plain\n---\n\nNo steps.\n");
  assert.equal(await expandTypedSkill("/zzhitm-echo hi there", cwd, "s"), "Said: hi there");
  assert.equal(await expandTypedSkill("/zzhitm-plain", cwd, "s"), undefined);
  assert.equal(await expandTypedSkill("/zzhitm-missing", cwd, "s"), undefined);
});
