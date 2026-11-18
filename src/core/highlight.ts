// Colours code fences with the editor's own theme: Shiki splits the code with the
// same TextMate grammars VS Code uses and colours it with the theme the extension
// sends (src/core/theme.ts). Language servers' semantic colouring, which VS Code
// adds on top in some languages, is not reproduced.
// Every language Shiki has can be coloured, but a grammar loads only when a fence
// first asks for it: the fence shows plain until then, and the page is told, so it
// can draw it again.
// Runs in the webview; kept free of DOM and VS Code so tests run in Node.

import { createHighlighterCore, type HighlighterCore, type ThemedToken } from "shiki/core";
import { createOnigurumaEngine } from "shiki/engine/oniguruma";
import { bundledLanguages } from "shiki/langs";
import type { EditorTheme } from "./theme.ts";

export interface CodeHighlighter {
  /**
   * A fence's code as HTML, or "" to leave it plain: no theme yet, a language Shiki
   * does not have, or one whose grammar is still loading (this starts the load).
   */
  highlight(code: string, lang: string): string;
  /** The editor's theme, or null to leave fences plain. */
  setTheme(theme: EditorTheme | null): void;
}

const ITALIC = 1;
const BOLD = 2;
const UNDERLINE = 4;
const STRIKETHROUGH = 8;

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function tokenHtml(token: ThemedToken, fg: string): string {
  const style: string[] = [];
  if (token.color && token.color.toLowerCase() !== fg) style.push(`color:${token.color}`);
  const font = token.fontStyle ?? 0;
  if (font & ITALIC) style.push("font-style:italic");
  if (font & BOLD) style.push("font-weight:bold");
  const lines = [font & UNDERLINE && "underline", font & STRIKETHROUGH && "line-through"].filter(Boolean);
  if (lines.length) style.push(`text-decoration:${lines.join(" ")}`);
  const text = escapeHtml(token.content);
  return style.length ? `<span style="${style.join(";")}">${text}</span>` : text;
}

/**
 * `loaded` is called each time a grammar is in, so fences drawn plain can be drawn
 * again; not when one fails to load: those fences stay plain.
 */
export async function createCodeHighlighter(loaded: () => void): Promise<CodeHighlighter> {
  const shiki: HighlighterCore = await createHighlighterCore({
    themes: [],
    langs: [],
    engine: createOnigurumaEngine(import("shiki/wasm")),
  });
  /** Names and aliases of the grammars in, those they embed included. */
  const known = new Set<string>();
  /** Grammars asked for, by their import, which a name and its aliases share. */
  const asked = new Set<unknown>();
  const load = (lang: keyof typeof bundledLanguages) => {
    const grammar = bundledLanguages[lang];
    if (asked.has(grammar)) return;
    asked.add(grammar);
    shiki.loadLanguage(grammar).then(
      () => {
        for (const name of shiki.getLoadedLanguages()) known.add(name);
        loaded();
      },
      (err) => console.error(`grammar for ${lang} failed to load`, err),
    );
  };
  let theme: { name: string; fg: string } | undefined;
  let count = 0;
  return {
    setTheme(next) {
      if (!next) {
        theme = undefined;
        return;
      }
      // A new name each time, so Shiki never serves an older theme it cached by name.
      const name = `editor-${++count}`;
      shiki.loadThemeSync({ ...next, name });
      theme = { name, fg: shiki.getTheme(name).fg.toLowerCase() };
    },
    highlight(code, lang) {
      const id = lang.toLowerCase();
      if (!theme) return "";
      if (!known.has(id)) {
        if (Object.hasOwn(bundledLanguages, id)) load(id as keyof typeof bundledLanguages);
        return "";
      }
      try {
        return shiki
          .codeToTokensBase(code.replace(/\n$/, ""), { lang: id, theme: theme.name })
          .map((line) => line.map((t) => tokenHtml(t, theme!.fg)).join(""))
          .join("\n") + "\n";
      } catch {
        return "";
      }
    },
  };
}
