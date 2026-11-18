import { test } from "node:test";
import assert from "node:assert/strict";
import { createCodeHighlighter } from "../src/core/highlight.ts";
import type { EditorTheme } from "../src/core/theme.ts";

const theme: EditorTheme = {
  name: "Test",
  type: "dark",
  colors: { "editor.foreground": "#EEEEEE", "editor.background": "#000000" },
  tokenColors: [
    { settings: { foreground: "#eeeeee" } },
    { scope: ["keyword", "storage"], settings: { foreground: "#ff0000", fontStyle: "italic" } },
    { scope: "string", settings: { foreground: "#00ff00" } },
    { scope: "comment", settings: { foreground: "#888888", fontStyle: "bold underline" } },
  ],
};

let loads = 0;
let onLoad = () => {};
const highlighter = await createCodeHighlighter(() => {
  loads++;
  onLoad();
});

/** Asks once, so the grammar loads, and waits until it is in. */
async function load(lang: string): Promise<void> {
  const done = new Promise<void>((resolve) => (onLoad = resolve));
  assert.equal(highlighter.highlight("x", lang), "");
  await done;
}

test("nothing is coloured before the theme comes", () => {
  assert.equal(highlighter.highlight("const a = 1;", "ts"), "");
});

test("a grammar loads when a fence first asks for it, once for a name and its aliases", async () => {
  highlighter.setTheme(theme);
  const before = loads;
  assert.equal(highlighter.highlight("x = 1", "py"), "");
  await load("python");
  assert.equal(loads, before + 1);
  assert.match(highlighter.highlight("x = 'a'", "py"), /color:#00FF00/);
  assert.match(highlighter.highlight("x = 'a'", "python"), /color:#00FF00/);
});

test("code takes the theme's colours; the default colour carries no style", async () => {
  highlighter.setTheme(theme);
  await load("ts");
  const html = highlighter.highlight('const a = "<b>"; // note\n', "TS");
  assert.match(html, /^<span style="color:#FF0000;font-style:italic">const<\/span> a /);
  assert.match(html, /<span style="color:#00FF00">&#34;&#60;b&#62;&#34;<\/span>/);
  assert.match(html, /font-weight:bold;text-decoration:underline">\/\/ note<\/span>/);
  assert.ok(html.endsWith("\n") && !html.endsWith("\n\n"));
});

test("aliases work; unknown languages and plain text stay plain", async () => {
  highlighter.setTheme(theme);
  await load("sh");
  assert.match(highlighter.highlight("echo 'hi'", "sh"), /color:#00FF00/);
  assert.equal(highlighter.highlight("x", "nosuchlang"), "");
  assert.equal(highlighter.highlight("x", "text"), "");
});

test("a new theme replaces the old one, and null leaves code plain", async () => {
  highlighter.setTheme(theme);
  await load("json");
  highlighter.setTheme({ ...theme, tokenColors: [{ scope: "string", settings: { foreground: "#0000ff" } }] });
  assert.match(highlighter.highlight('"a"', "json"), /color:#0000FF/);
  highlighter.setTheme(null);
  assert.equal(highlighter.highlight('"a"', "json"), "");
});
