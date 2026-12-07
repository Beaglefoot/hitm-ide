import { test } from "node:test";
import assert from "node:assert/strict";
import { commentsOnly } from "../src/core/comments.ts";

// P89: references in code are read in its comments only.

/** The words left, one comment's per line, so positions are checked separately. */
const kept = (text: string, language: string) =>
  commentsOnly(text, language)!
    .split("\n")
    .map((l) => l.trim().replace(/\s+/g, " "));

test("only the comments are kept, at their places, markers and strings blanked", () => {
  const code = 'const u = "http://x // y"; // see PLT-1\n/* P36\n * DESIGN.md#outline */ let t = `a\n// b`;';
  const out = commentsOnly(code, "typescript")!;
  assert.equal(out.length, code.length);
  assert.deepEqual(kept(code, "typescript"), ["see PLT-1", "P36", "* DESIGN.md#outline", ""]);
  assert.equal(out.indexOf("PLT-1"), code.indexOf("PLT-1"));
  assert.equal(out.indexOf("DESIGN.md"), code.indexOf("DESIGN.md"));
});

test("a line comment ends at the line, a string at its quote or the line's end, an escaped quote inside it", () => {
  assert.deepEqual(kept('a = "x\\" // no" // yes\nb = "open // still string\n// c', "c"), ["yes", "", "c"]);
  assert.deepEqual(kept("let r = 'a; // P1\nfn f<'a>() {} // P2", "rust"), ["P1", "P2"]);
});

test("Python: # comments and docstrings, not a # in a string", () => {
  assert.deepEqual(kept('"""Per P13."""\nx = "#1"  # P14\ny=2# P15', "python"), ["Per P13.", "P14", "P15"]);
});

test("a shell # starts a comment only at the line's start or after a space", () => {
  assert.deepEqual(kept("echo a#b ${#x} # P7\n#P8", "shellscript"), ["P7", "P8"]);
});

test("SQL, Lua, HTML and Lisp write comments their own way", () => {
  assert.deepEqual(kept("select '--' -- P1\n/* P2 */", "sql"), ["P1", "P2"]);
  assert.deepEqual(kept("--[[ P1 ]] x = 1 -- P2", "lua"), ["P1 P2"]);
  assert.deepEqual(kept('<p title="x">P0</p><!-- P1 -->', "html"), ["P1"]);
  assert.deepEqual(kept('(def x "; no") ; P1', "clojure"), ["P1"]);
});

test("an unclosed block comment runs to the end; a language it does not know has none", () => {
  assert.deepEqual(kept("x /* P1\nP2", "java"), ["P1", "P2"]);
  assert.equal(commentsOnly("// P1", "plaintext"), undefined);
});
