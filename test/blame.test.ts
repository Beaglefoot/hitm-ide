import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { blameLenses, blameRuns, lensTitle, lensTooltip, parseBlame, parseCommits, readBlame, readCommits } from "../src/core/blame.ts";
import { commentLines } from "../src/core/comments.ts";
import { parseDecision } from "../src/core/documents.ts";

// P88: a CodeLens over lines whose last commit cites a decision, though the code does not.

const A = "a".repeat(40);
const B = "b".repeat(40);
const ZERO = "0".repeat(40);

test("blame's porcelain gives each line's commit, none for a line not yet committed", () => {
  const porcelain = [
    `${A} 1 1 2`,
    "author Someone",
    "summary First",
    "filename x.ts",
    "\tconst a = 1;",
    `${A} 2 2`,
    "\tconst b = 2;",
    `${ZERO} 3 3 1`,
    "author Not Committed Yet",
    "filename x.ts",
    "\tconst c = 3;",
    `${B} 3 4 1`,
    "previous " + A + " x.ts",
    "filename x.ts",
    "\t" + A + " 9 9",
  ].join("\n");
  assert.deepEqual(parseBlame(porcelain), [A, A, undefined, B]);
});

test("runs are adjacent lines from one commit; a line not committed breaks them", () => {
  assert.deepEqual(blameRuns([A, A, B, undefined, B, A]), [
    { commit: A, start: 0, end: 1 },
    { commit: B, start: 2, end: 2 },
    { commit: B, start: 4, end: 4 },
    { commit: A, start: 5, end: 5 },
  ]);
});

test("log records split into id, short id, subject and the whole message", () => {
  const out = `${A}\x1faaaaaaa\x1fFocus the composer\x1fFocus the composer\n\nPer ADR 20261204-153000.\n\x1e\n${B}\x1fbbbbbbb\x1fOther\x1fOther\n\x1e\n`;
  assert.deepEqual(parseCommits(out), [
    { id: A, short: "aaaaaaa", subject: "Focus the composer", message: "Focus the composer\n\nPer ADR 20261204-153000." },
    { id: B, short: "bbbbbbb", subject: "Other", message: "Other" },
  ]);
});

test("a lens per decision over each run, unless the run or the comment just above cites it", () => {
  const runs = [
    { commit: A, start: 2, end: 3 },
    { commit: B, start: 6, end: 6 },
    { commit: A, start: 9, end: 9 },
  ];
  const cites = (c: string) => (c === A ? ["adr:1", "adr:2"] : []);
  // Lines 0-1 are a comment just above the first run, citing adr:1; line 8 is code citing adr:2.
  const comment = (line: number) => line <= 1;
  const lenses = blameLenses(runs, cites, [{ line: 0, key: "adr:1" }, { line: 9, key: "adr:2" }], comment);
  assert.deepEqual(lenses, [
    { line: 2, key: "adr:2", commit: A },
    { line: 9, key: "adr:1", commit: A },
  ]);
  // Not a comment: a citation two lines up does not count.
  assert.equal(blameLenses(runs.slice(0, 1), cites, [{ line: 0, key: "adr:1" }], () => false).length, 2);
});

test("which lines are a comment and nothing else", () => {
  const code = ["/**", " * Why.", " */", "const a = 1; // trailing", "", "// alone", 'const s = "// not one";', "  //"].join("\n");
  assert.deepEqual(commentLines(code, "typescript"), [true, true, true, false, false, true, false, true]);
  assert.deepEqual(commentLines("# a\nx = 1\n'''doc'''", "python"), [true, false, true]);
  assert.equal(commentLines("x", "brainfuck"), undefined);
});

const FOCUS = "---\nid: 20261204-153000\nstatus: active\n---\n# Composer takes the [focus](x.md)\n";
const OLD = "---\nid: 20261101-090000\nstatus: replaced by 20261106-163402\n---\n# Side discussions start empty\n";
const NEW = "---\nid: 20261106-163402\nstatus: active\n---\n# Side discussions fork the main session\n";

test("a lens names the decision and its status, what replaced it, and the commit in its tooltip", () => {
  const focus = parseDecision("docs/decisions/20261204-153000-focus.md", "/p/f.md", FOCUS)!;
  const old = parseDecision("docs/decisions/20261101-090000-old.md", "/p/o.md", OLD)!;
  const fork = parseDecision("docs/decisions/20261106-163402-fork.md", "/p/n.md", NEW)!;
  assert.equal(lensTitle(focus), "ADR · Composer takes the focus · active");
  assert.equal(lensTitle(old, fork), "ADR · Side discussions start empty · replaced by Side discussions fork the main session");
  assert.equal(lensTitle(old), "ADR · Side discussions start empty · replaced by ADR 20261106-163402");
  assert.equal(lensTooltip({ id: A, short: "aaaaaaa", subject: "Focus it", message: "" }), "Last changed in aaaaaaa: Focus it");
});

test("blame reads the file as the editor has it, and the commits' messages from git", async () => {
  const repo = mkdtempSync(join(tmpdir(), "hitm-blame-"));
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: repo, encoding: "utf8" });
  git("init", "-q");
  writeFileSync(join(repo, "a.ts"), "one\ntwo\n");
  git("add", "a.ts");
  git("commit", "-q", "-m", "First");
  writeFileSync(join(repo, "a.ts"), "one\nTWO\n");
  git("commit", "-q", "-am", "Second\n\nPer ADR 20261204-153000.");
  const [first, second] = git("log", "--reverse", "--format=%H").trim().split("\n");
  // An unsaved line between them is not committed.
  assert.deepEqual(await readBlame(repo, "a.ts", "one\nnew\nTWO\n"), [first, undefined, second]);
  assert.equal(await readBlame(repo, "untracked.ts", "x\n"), undefined);
  const read = await readCommits(repo, [second, first, "f".repeat(40)]);
  assert.deepEqual(
    read.map((c) => [c.id, c.subject, c.message]),
    [
      [second, "Second", "Second\n\nPer ADR 20261204-153000."],
      [first, "First", "First"],
    ],
  );
});
