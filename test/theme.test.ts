import { test } from "node:test";
import assert from "node:assert/strict";
import { customize, isNamed, parseJsonc, readThemeFile, termColors, themeType } from "../src/core/theme.ts";

test("theme files may have comments and trailing commas, but strings keep theirs", () => {
  const text = `{
    // a comment
    "url": "https://x.y/*not a comment*/", /* another */
    "list": [1, 2,],
  }`;
  assert.deepEqual(parseJsonc(text), { url: "https://x.y/*not a comment*/", list: [1, 2] });
});

test("an included theme comes first, so the including one wins", async () => {
  const files: Record<string, string> = {
    "/t/modern.json": `{ "include": "./plus.json", "colors": { "editor.foreground": "#111" },
      "tokenColors": [{ "scope": "string", "settings": { "foreground": "#222" } }] }`,
    "/t/plus.json": `{ "include": "./rules.json", "colors": { "editor.foreground": "#000", "editor.background": "#fff" } }`,
    "/t/rules.json": `{ "tokenColors": "./rules-list.json" }`,
    "/t/rules-list.json": `{ "tokenColors": [{ "scope": "string", "settings": { "foreground": "#333" } }] }`,
  };
  const theme = await readThemeFile("/t/modern.json", async (f) => files[f] ?? "");
  assert.deepEqual(theme.colors, { "editor.foreground": "#111", "editor.background": "#fff" });
  assert.deepEqual(theme.tokenColors.map((r) => r.settings.foreground), ["#333", "#222"]);
});

test("a plist tokenColors file gives no rules rather than failing", async () => {
  const theme = await readThemeFile("/t/a.json", async () => `{ "tokenColors": "./a.tmTheme" }`);
  assert.deepEqual(theme.tokenColors, []);
});

test("token colour customizations follow the theme's rules: general, then for this theme", () => {
  const rules = customize(
    [{ scope: "comment", settings: { foreground: "#000" } }],
    {
      comments: "#111",
      strings: { foreground: "#222", fontStyle: "italic" },
      textMateRules: [{ scope: "keyword", settings: { foreground: "#333" } }],
      "[Gruvbox Dark Medium]": { numbers: "#444" },
      "[*Light*]": { numbers: "#555" },
      "[Other][*Dark*]": { types: "#666" },
    },
    "Gruvbox Dark Medium",
  );
  assert.deepEqual(rules.map((r) => r.settings.foreground), ["#000", "#111", "#222", "#333", "#444", "#666"]);
  assert.deepEqual(rules[1].scope, ["comment", "punctuation.definition.comment"]);
  assert.equal(rules[2].settings.fontStyle, "italic");
  assert.equal(customize(rules, undefined, "x"), rules);
});

test("the colorTheme setting names a theme by its id or label, built-ins with Default in front", () => {
  assert.ok(isNamed("Gruvbox Dark Medium", { label: "Gruvbox Dark Medium", path: "x" }, "Gruvbox Dark Medium"));
  assert.ok(isNamed("Default Dark Modern", { id: "Dark Modern", path: "x" }, "Dark Modern"));
  assert.ok(!isNamed("Dark", { id: "Dark Modern", path: "x" }, "Dark Modern"));
  assert.equal(themeType("vs"), "light");
  assert.equal(themeType("hc-light"), "light");
  assert.equal(themeType("hc-black"), "dark");
});

test("term words take the colours the editor gives the terms server's tokens: general rules, then this theme's", () => {
  // As VS Code merges the extension's defaults with the user's setting.
  const setting = {
    rules: { hitmTerm: "#4EC9B0", hitmRetiredWord: "#CCA700", hitmOpenWord: "#C586C0" },
    "[*Light*]": { rules: { hitmTerm: "#267F99", hitmRetiredWord: "#BF8803", hitmOpenWord: "#AF00DB" } },
    "[Monokai]": { rules: { "hitmTerm:markdown": { foreground: "#A6E22E", bold: true } } },
  };
  assert.deepEqual(termColors(setting, "Default Dark Modern"), { term: "#4EC9B0", retired: "#CCA700", open: "#C586C0" });
  assert.deepEqual(termColors(setting, "Default Light Modern"), { term: "#267F99", retired: "#BF8803", open: "#AF00DB" });
  assert.equal(termColors(setting, "Monokai").term, "#A6E22E");
  assert.deepEqual(termColors(undefined, "x"), {});
});
