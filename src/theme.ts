// Finds the editor's active colour theme among the installed extensions (the
// built-in themes are extensions too) and reads it for the panels, so code fences
// take the editor's colours. Says when the theme or the user's token colour
// customizations change.

import * as vscode from "vscode";
import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { customize, isNamed, readThemeFile, termColors, themeType, type EditorTheme, type TermColors, type ThemeContribution } from "./core/theme.ts";

type Log = (line: string) => void;

/** The uiTheme of each kind of theme, and the setting that names its preferred theme. */
const KINDS: Record<vscode.ColorThemeKind, { ui: string; preferred: string }> = {
  [vscode.ColorThemeKind.Light]: { ui: "vs", preferred: "preferredLightColorTheme" },
  [vscode.ColorThemeKind.Dark]: { ui: "vs-dark", preferred: "preferredDarkColorTheme" },
  [vscode.ColorThemeKind.HighContrast]: { ui: "hc-black", preferred: "preferredHighContrastColorTheme" },
  [vscode.ColorThemeKind.HighContrastLight]: { ui: "hc-light", preferred: "preferredHighContrastLightColorTheme" },
};

/** VS Code's own theme for each kind, used when the active one cannot be read. */
const DEFAULTS: Record<string, string> = {
  vs: "Default Light+",
  "vs-dark": "Default Dark+",
  "hc-black": "Default High Contrast",
  "hc-light": "Default High Contrast Light",
};

const SETTINGS = [
  "workbench.colorTheme",
  "workbench.preferredLightColorTheme",
  "workbench.preferredDarkColorTheme",
  "workbench.preferredHighContrastColorTheme",
  "workbench.preferredHighContrastLightColorTheme",
  "editor.tokenColorCustomizations",
  "editor.semanticTokenColorCustomizations",
];

interface Found {
  name: string;
  file: string;
  ui: string;
}

/** A label like "%darkPlusColorThemeLabel%" in the extension's package.nls.json. */
function localized(label: string | undefined, extensionPath: string): string | undefined {
  const key = /^%(.+)%$/.exec(label ?? "")?.[1];
  if (!key) return label;
  const file = join(extensionPath, "package.nls.json");
  try {
    if (existsSync(file)) return (JSON.parse(readFileSync(file, "utf8")) as Record<string, string>)[key] ?? label;
  } catch {
    // An unreadable file leaves the key, which matches nothing.
  }
  return label;
}

function findTheme(name: string): Found | undefined {
  for (const ext of vscode.extensions.all) {
    const themes = (ext.packageJSON?.contributes?.themes ?? []) as ThemeContribution[];
    for (const theme of themes) {
      if (!theme?.path) continue;
      if (isNamed(name, theme, localized(theme.label, ext.extensionPath))) {
        return { name, file: join(ext.extensionPath, theme.path), ui: theme.uiTheme ?? "vs-dark" };
      }
    }
  }
  return undefined;
}

/**
 * The active theme: the colorTheme setting, unless VS Code shows another kind of
 * theme than that one is (it follows the OS when detecting the colour scheme), in
 * which case the preferred theme for the kind shown; failing both, VS Code's
 * default theme for the kind.
 */
function activeTheme(): Found | undefined {
  const workbench = vscode.workspace.getConfiguration("workbench");
  const kind = KINDS[vscode.window.activeColorTheme.kind] ?? KINDS[vscode.ColorThemeKind.Dark];
  const named = workbench.get<string>("colorTheme");
  const chosen = named ? findTheme(named) : undefined;
  if (chosen?.ui === kind.ui) return chosen;
  const preferred = workbench.get<string>(kind.preferred);
  return (preferred && findTheme(preferred)) || findTheme(DEFAULTS[kind.ui]) || chosen;
}

class EditorThemes {
  private cached?: Promise<EditorTheme | null>;
  private readonly emitter = new vscode.EventEmitter<void>();
  readonly onDidChange = this.emitter.event;
  private log: Log = () => {};

  init(context: vscode.ExtensionContext, log: Log): void {
    this.log = log;
    const changed = () => {
      this.cached = undefined;
      this.emitter.fire();
    };
    context.subscriptions.push(
      this.emitter,
      vscode.window.onDidChangeActiveColorTheme(changed),
      vscode.extensions.onDidChange(changed),
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (SETTINGS.some((s) => e.affectsConfiguration(s))) changed();
      }),
    );
  }

  /** The active theme, read once until it changes; null when it cannot be found or read. */
  current(): Promise<EditorTheme | null> {
    return (this.cached ??= this.read());
  }

  /** What a page needs: the theme for code fences, and the colours term words take in the editor. */
  async forPage(): Promise<{ theme: EditorTheme | null; terms: TermColors }> {
    return { theme: await this.current(), terms: this.termColors() };
  }

  /** The colours term words take in the editor under the active theme, its name read as VS Code matches `[*Light*]`. */
  termColors(): TermColors {
    const name = activeTheme()?.name ?? DEFAULTS[(KINDS[vscode.window.activeColorTheme.kind] ?? KINDS[vscode.ColorThemeKind.Dark]).ui];
    return termColors(vscode.workspace.getConfiguration("editor").get("semanticTokenColorCustomizations"), name);
  }

  private async read(): Promise<EditorTheme | null> {
    const found = activeTheme();
    if (!found) {
      this.log("colour theme: none found for code fences");
      return null;
    }
    try {
      const { colors, tokenColors } = await readThemeFile(found.file, (f) => readFile(f, "utf8"));
      const customizations = vscode.workspace.getConfiguration("editor").get("tokenColorCustomizations");
      return { name: found.name, type: themeType(found.ui), colors, tokenColors: customize(tokenColors, customizations, found.name) };
    } catch (err) {
      this.log(`colour theme: could not read ${found.file}: ${(err as Error).message}`);
      return null;
    }
  }
}

export const editorThemes = new EditorThemes();
