import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { entryWithWord, hasFlag, proposable, proposeArgs } from "../src/core/proposeTerm.ts";
import type { TermEntry } from "../src/core/types.ts";

const entry = (id: number, term: string, words: string[]): TermEntry => ({ id, status: term ? "settled" : "open", idea: "", rec: "", term, words });
const terms = [entry(1, "hover card", ["hover card", "pop-up"]), entry(2, "", ["side chat", "side conversation"])];

test("P74: a word or short phrase can be proposed, trimmed of quotes and punctuation around it", () => {
  assert.equal(proposable("pop-over"), "pop-over");
  assert.equal(proposable("  “feature   set”,  "), "feature set");
  assert.equal(proposable("(the outline view)."), "the outline view");
  assert.equal(proposable("`dec ledger`"), "dec ledger");
  assert.equal(proposable("набор фич"), "набор фич");
});

test("P74: a passage, a line break, a number or an option of terms is not a term", () => {
  assert.equal(proposable("one two three four five six seven"), undefined);
  assert.equal(proposable("x".repeat(61)), undefined);
  assert.equal(proposable("first line\nsecond line"), undefined);
  assert.equal(proposable("42 %"), undefined);
  assert.equal(proposable("a -w b"), undefined);
  assert.equal(proposable("at @ home"), undefined);
  assert.ok(hasFlag("use --rec here") && !hasFlag("a well-known -word"));
});

test("P74: a word some entry already has, settled or open, in any case, is not proposed again", () => {
  assert.equal(proposable("Pop-up", terms), undefined);
  assert.equal(proposable("hover card", terms), undefined);
  assert.equal(proposable("Side Conversation", terms), undefined);
  assert.equal(entryWithWord(terms, "SIDE CHAT")?.id, 2);
  assert.equal(proposable("side panel", terms), "side panel");
});

test("P74: terms propose files the idea, the words and the term, whatever characters they hold", () => {
  const root = resolve(import.meta.dirname, "..");
  const env: NodeJS.ProcessEnv = { ...process.env, PATH: [join(root, "tools", "terms", "scripts"), process.env.PATH ?? ""].join(delimiter) };
  delete env.CLAUDE_CODE_SESSION_ID;
  const dir = mkdtempSync(join(tmpdir(), "hitm-propose-"));
  const args = proposeArgs("what `ls` in $HOME? lists,  it's", ["it's", "its contents"], "its contents");
  assert.deepEqual(args, ["propose", "what", "`ls`", "in", "$HOME?", "lists,", "it's", "-w", "it's", "-w", "its", "contents", "-r", "its", "contents"]);
  assert.equal(execFileSync("terms", args, { cwd: dir, env, encoding: "utf8" }), "T1 proposed: its contents\n");
  const list = JSON.parse(readFileSync(join(dir, ".claude", "terms.json"), "utf8"));
  const [e] = Object.values(list.entries) as Array<{ idea: string; rec: string; words: string[] }>;
  assert.equal(e.idea, "what `ls` in $HOME? lists, it's");
  assert.equal(e.rec, "its contents");
  assert.deepEqual([...e.words].sort(), ["it's", "its contents"]);
});
