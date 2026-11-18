// The editor's colour theme, as code fences need it: the theme file's colours and
// token rules, with its includes followed and the user's
// editor.tokenColorCustomizations applied, as VS Code applies them. The extension
// finds the file (src/theme.ts); the page colours fences with it
// (src/core/highlight.ts). Kept free of VS Code so tests run in Node.

import { dirname, resolve } from "node:path";

export interface TokenRule {
  name?: string;
  scope?: string | string[];
  settings: { foreground?: string; background?: string; fontStyle?: string };
}

/** What the page needs of a theme: enough for Shiki to read it as a VS Code theme. */
export interface EditorTheme {
  name: string;
  type: "dark" | "light";
  colors: Record<string, string>;
  tokenColors: TokenRule[];
}

/** A theme as an extension contributes it in package.json. */
export interface ThemeContribution {
  id?: string;
  label?: string;
  uiTheme?: string;
  path: string;
}

/** JSON with comments and trailing commas, as theme files and settings are written. */
export function parseJsonc(text: string): unknown {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      const start = i;
      for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === "\\") i++;
      out += text.slice(start, i + 1);
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (c === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end < 0 ? text.length : end + 1;
    } else out += c;
  }
  // Commas before a closing bracket; strings are already copied as they are, so
  // this can only meet one inside a string that holds ",}" literally, which
  // theme files do not.
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}

type Read = (file: string) => Promise<string>;

/**
 * A theme file's colours and token rules, the files it includes first, so its own
 * rules come later and win. A `tokenColors` that names a file is read from it when
 * that file is JSON; the old .tmTheme (plist) files give no rules.
 */
export async function readThemeFile(
  file: string,
  read: Read,
  depth = 0,
): Promise<{ colors: Record<string, string>; tokenColors: TokenRule[] }> {
  const theme = parseJsonc(await read(file)) as {
    include?: string;
    colors?: Record<string, string>;
    tokenColors?: TokenRule[] | string;
  };
  const base =
    theme.include && depth < 8
      ? await readThemeFile(resolve(dirname(file), theme.include), read, depth + 1)
      : { colors: {}, tokenColors: [] };
  let own: TokenRule[] = [];
  if (Array.isArray(theme.tokenColors)) own = theme.tokenColors;
  else if (typeof theme.tokenColors === "string" && /\.json$/i.test(theme.tokenColors)) {
    const rules = parseJsonc(await read(resolve(dirname(file), theme.tokenColors))) as { tokenColors?: TokenRule[] } | TokenRule[];
    own = Array.isArray(rules) ? rules : (rules.tokenColors ?? []);
  }
  return { colors: { ...base.colors, ...theme.colors }, tokenColors: [...base.tokenColors, ...own] };
}

/** The scopes behind the short keys of editor.tokenColorCustomizations, as VS Code maps them. */
const GROUPS: Record<string, string[]> = {
  comments: ["comment", "punctuation.definition.comment"],
  strings: ["string", "meta.embedded.assembly"],
  keywords: ["keyword - keyword.operator", "keyword.control", "storage", "storage.type"],
  numbers: ["constant.numeric"],
  types: ["entity.name.type", "entity.name.class", "support.type", "support.class"],
  functions: ["entity.name.function", "support.function"],
  variables: ["variable", "entity.name.variable"],
};

type Customization = Record<string, unknown>;

function rulesOf(custom: Customization): TokenRule[] {
  const rules: TokenRule[] = [];
  for (const [key, scopes] of Object.entries(GROUPS)) {
    const value = custom[key];
    if (typeof value === "string") rules.push({ scope: scopes, settings: { foreground: value } });
    else if (value && typeof value === "object") rules.push({ scope: scopes, settings: value as TokenRule["settings"] });
  }
  if (Array.isArray(custom.textMateRules)) rules.push(...(custom.textMateRules as TokenRule[]));
  return rules;
}

/** True when a `[Theme A][*Dark*]` key names the theme; `*` matches any run of characters. */
function keyNames(key: string, theme: string): boolean {
  const names = key.match(/\[[^\]]*\]/g);
  if (!names || names.join("") !== key) return false;
  return names.some((n) => {
    const pattern = n.slice(1, -1).split("*").map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
    return new RegExp(`^${pattern}$`, "i").test(theme);
  });
}

/** The theme's rules with editor.tokenColorCustomizations after them: the general ones, then those for this theme. */
export function customize(rules: TokenRule[], customizations: unknown, theme: string): TokenRule[] {
  if (!customizations || typeof customizations !== "object") return rules;
  const custom = customizations as Customization;
  const own = Object.entries(custom)
    .filter(([key, value]) => key.startsWith("[") && value && typeof value === "object" && keyNames(key, theme))
    .flatMap(([, value]) => rulesOf(value as Customization));
  return [...rules, ...rulesOf(custom), ...own];
}

/** Whether a contribution is the theme the colorTheme setting names, by its id or its label. */
export function isNamed(name: string, theme: ThemeContribution, label: string | undefined): boolean {
  // Built-in themes are named "Default Dark Modern" in settings, "Dark Modern" in package.json.
  const names = [name, name.replace(/^Default /, "")];
  return names.some((n) => n === theme.id || n === label);
}

export function themeType(uiTheme: string | undefined): "dark" | "light" {
  return uiTheme === "vs" || uiTheme === "hc-light" ? "light" : "dark";
}
