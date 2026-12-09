import { test } from "node:test";
import assert from "node:assert/strict";
import { CommentReader } from "../src/core/commentReader.ts";

// P91: a code file's comments come from `terms comments --serve`, one JSON line a
// request; here a stand-in for it answers as the tool does.

const SERVE = `
const rl = require("node:readline").createInterface({ input: process.stdin });
rl.on("line", (line) => {
  const req = JSON.parse(line);
  if (req.path.endsWith(".md")) return void console.log(JSON.stringify({ id: req.id, language: null, text: null }));
  if (req.path === "crash") process.exit(3);
  if (req.path.endsWith(".fs")) return void console.log(JSON.stringify({ id: req.id, language: "Forth", text: "", undecided: ["Forth", "F#"], pattern: "*.fs" }));
  if (req.path === "bad") return void console.log(JSON.stringify({ id: req.id, error: "no lexer" }));
  console.log(JSON.stringify({ id: req.id, language: req.language ?? "TypeScript", text: req.text.replace(/^[^/]*\\/\\//gm, (m) => " ".repeat(m.length)) }));
});`;

test("a code file's comments come back at their places; a file that is not code has none", async () => {
  const reader = new CommentReader(process.execPath, ["-e", SERVE]);
  try {
    const [ts, md, named, fs] = await Promise.all([
      reader.read("/p/a.ts", "let x = 1; // a popUp\n"),
      reader.read("/p/README.md", "# Read me\n"),
      reader.read("untitled", "x // y", "python"),
      reader.read("/p/a.fs", ""),
    ]);
    assert.deepEqual(ts, { language: "TypeScript", text: "              a popUp\n" });
    assert.equal(md, undefined);
    assert.deepEqual(named, { language: "python", text: "     y" });
    // A name several lexers claim, read differently, with no attribute: which, and the pattern to ask about.
    assert.deepEqual(fs, { language: "Forth", text: "", undecided: ["Forth", "F#"], pattern: "*.fs" });
  } finally {
    reader.dispose();
  }
});

test("without terms, or once it stops, files have no comments, and the log says why", async () => {
  const logged: string[] = [];
  const missing = new CommentReader("/no/such/terms", ["comments", "--serve"], (l) => logged.push(l));
  assert.equal(await missing.read("/p/a.ts", "// x"), undefined);
  assert.match(logged.join("\n"), /cannot start \/no\/such\/terms/);
  const reader = new CommentReader(process.execPath, ["-e", SERVE], (l) => logged.push(l));
  try {
    assert.equal(await reader.read("bad", "// x"), undefined);
    assert.match(logged.join("\n"), /no lexer/);
    assert.equal(await reader.read("crash", "// x"), undefined);
  } finally {
    reader.dispose();
  }
});
