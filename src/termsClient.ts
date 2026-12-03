// Starts the terms language server (src/termsServer.ts) for Markdown files:
// hover cards, go to definition and find references for the term list's words.
//
// Near matches are drawn here as the conversation panel draws them: a dotted
// underline across the whole match. VS Code draws a Hint diagnostic only as three
// dots under its start, and would draw them under the underline too, so the
// server's near-match hints are kept out of VS Code's diagnostics and drawn as a
// decoration, with the hint's text as its hover; Ctrl+. still gets them, so the
// server offers its quick fixes. Another editor gets the hints as the server
// sends them and shows them its own way.

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import * as vscode from "vscode";
import { LanguageClient, TransportKind, type Location, type ServerOptions } from "vscode-languageclient/node";
import { binary } from "./core/commands.ts";
import {
  buttonSvg,
  defaultButtonColours,
  HOVER_COMMANDS,
  hintHover,
  retiredHover,
  termHover,
  type ButtonColours,
  type ButtonImages,
  type HoverPlace,
} from "./core/hoverCard.ts";
import type { NearHit } from "./core/nearMatch.ts";
import { isRetired, type Spread } from "./core/termMatch.ts";
import type { TermEntry } from "./core/types.ts";
import { editorThemes } from "./theme.ts";

/** What the server says about the word under a hover, to draw its card (hitm/cardAt). */
interface CardAt {
  entry: TermEntry;
  word: string;
  matched: string;
  spread: Spread;
}

/** What a near-match hint carries for its card. */
type NearData = Pick<NearHit, "entry" | "word" | "matched" | "kind">;

/**
 * A hover card as the panel draws it (src/core/hoverCard.ts): HTML a hover
 * accepts, trusted to run only the card's own commands.
 */
function cardMarkdown(value: string): vscode.MarkdownString {
  const md = new vscode.MarkdownString(value);
  md.supportHtml = true;
  md.isTrusted = { enabledCommands: Object.values(HOVER_COMMANDS) };
  return md;
}

/**
 * The panel's buttons as images for the editor's hover cards, which cannot pad a
 * button: SVG files in the extension's storage, one per label and colours, in
 * the active theme's button colours.
 */
function buttonImages(context: vscode.ExtensionContext): ButtonImages {
  const dir = join(context.globalStorageUri.fsPath, "hover-buttons");
  const dark = () => vscode.window.activeColorTheme.kind !== vscode.ColorThemeKind.Light && vscode.window.activeColorTheme.kind !== vscode.ColorThemeKind.HighContrastLight;
  let colours: ButtonColours = defaultButtonColours(dark());
  const refresh = async () => {
    const theme = await editorThemes.current();
    const own = theme?.colors ?? {};
    const base = defaultButtonColours(theme ? theme.type === "dark" : dark());
    colours = {
      background: own["button.background"] ?? base.background,
      foreground: own["button.foreground"] ?? base.foreground,
      secondaryBackground: own["button.secondaryBackground"] ?? base.secondaryBackground,
      secondaryForeground: own["button.secondaryForeground"] ?? base.secondaryForeground,
    };
  };
  void refresh();
  context.subscriptions.push(editorThemes.onDidChange(() => void refresh()));
  return (label, primary) => {
    try {
      const { svg, width, height } = buttonSvg(label, primary, colours);
      const path = join(dir, `${createHash("sha1").update(svg).digest("hex").slice(0, 16)}.svg`);
      if (!existsSync(path)) {
        mkdirSync(dir, { recursive: true });
        writeFileSync(path, svg);
      }
      return { src: vscode.Uri.file(path).toString(), width, height };
    } catch {
      return undefined; // The flat chip, then.
    }
  };
}

function placeOf(document: vscode.TextDocument, line: number): HoverPlace {
  return { folder: dirname(document.uri.fsPath), uri: document.uri.toString(), line: line + 1 };
}

/**
 * Settle… on an open entry's hover card: pick the recommendation, another of its
 * words, or type the term, as the panel's box offers; then `terms N TERM`.
 */
async function settleTerm(folder: string, id: number, rec: string, others: string[]): Promise<void> {
  const another = "$(edit) Another term…";
  const items = [...new Set([rec, ...others].filter(Boolean))].map((label) => ({ label }));
  const picked = await vscode.window.showQuickPick([...items, { label: another }], { title: `Settle T${id}`, placeHolder: "The term for this idea" });
  if (!picked) return;
  const term = picked.label === another ? await vscode.window.showInputBox({ title: `Settle T${id}`, value: rec, prompt: "The term for this idea" }) : picked.label;
  if (!term?.trim()) return;
  const error = await new Promise<string>((resolve) =>
    execFile(binary("terms"), [String(id), term.trim()], { cwd: folder, timeout: 10_000 }, (err, _out, stderr) => resolve(err ? stderr.trim() || err.message : "")),
  );
  if (error) void vscode.window.showErrorMessage(`terms ${id}: ${error}`);
}

/** The server's hints at near matches: its own diagnostics, at the Hint level, coded "near". */
function isNearMatch(d: vscode.Diagnostic): boolean {
  const code = typeof d.code === "object" ? d.code.value : d.code;
  return d.source === "terms" && code === "near" && d.severity === vscode.DiagnosticSeverity.Hint;
}

/** The running client, for the panel's requests. */
let running: LanguageClient | undefined;

/** What the server answers about a term the panel shows. */
interface TermAnswer {
  definition: Location | null;
  references: Location[];
}

/**
 * Go to definition (P84) for term T<ID> of the project in FOLDER, as F12 on its
 * words in a document would; with REFERENCES, also every place they appear,
 * shown in the peek at the definition, as Shift+F12 would.
 */
export async function showTerm(folder: string, id: number, references: boolean): Promise<void> {
  const client = running;
  if (!client) return;
  const answer = await client.sendRequest<TermAnswer>("hitm/term", { folder, id, references });
  const definition = answer.definition && client.protocol2CodeConverter.asLocation(answer.definition);
  if (!definition) {
    void vscode.window.showWarningMessage(`T${id} is not in this project's term list.`);
    return;
  }
  await vscode.window.showTextDocument(definition.uri, { viewColumn: vscode.ViewColumn.One, selection: definition.range });
  if (!references) return;
  const places = answer.references.map((l) => client.protocol2CodeConverter.asLocation(l));
  await vscode.commands.executeCommand("editor.action.showReferences", definition.uri, definition.range.start, places);
}

export function registerTermsServer(context: vscode.ExtensionContext): void {
  const module = vscode.Uri.joinPath(context.extensionUri, "dist", "termsServer.cjs").fsPath;
  const server: ServerOptions = {
    run: { module, transport: TransportKind.stdio },
    debug: { module, transport: TransportKind.stdio, options: { execArgv: ["--nolazy", "--inspect=6011"] } },
  };

  const buttons = buttonImages(context);
  /** The near-match hints of each document, by its URI, as the server last sent them. */
  const near = new Map<string, vscode.Diagnostic[]>();
  const look = vscode.window.createTextEditorDecorationType({
    borderStyle: "none none dotted none",
    borderWidth: "0 0 1px 0",
    borderColor: new vscode.ThemeColor("editorHint.foreground"),
  });
  // A near match's hover is its card, from what its hint carries; its text alone without it.
  const draw = (editor: vscode.TextEditor) =>
    editor.setDecorations(
      look,
      (near.get(editor.document.uri.toString()) ?? []).map((d) => {
        const data = (d as { data?: NearData }).data;
        return { range: d.range, hoverMessage: data?.entry ? cardMarkdown(hintHover(data, placeOf(editor.document, d.range.start.line), buttons)) : d.message };
      }),
    );

  const client = new LanguageClient("hitm.terms", "HITM terms", server, {
    documentSelector: [{ scheme: "file", language: "markdown" }],
    middleware: {
      handleDiagnostics(uri, diagnostics, next) {
        near.set(uri.toString(), diagnostics.filter(isNearMatch));
        next(uri, diagnostics.filter((d) => !isNearMatch(d)));
        for (const editor of vscode.window.visibleTextEditors) if (editor.document.uri.toString() === uri.toString()) draw(editor);
      },
      // A word's hover is its card as the panel draws it; the server's Markdown when it has none.
      async provideHover(document, position, token, next) {
        const plain = await next(document, position, token);
        if (!plain || !running) return plain;
        const card = await running.sendRequest<CardAt | null>("hitm/cardAt", { uri: document.uri.toString(), line: position.line, character: position.character });
        if (!card) return plain;
        const at = placeOf(document, position.line);
        const colours = editorThemes.termColors();
        const value = isRetired(card.entry, card.word)
          ? retiredHover(card.entry, card.matched, card.spread, colours, at, buttons)
          : termHover(card.entry, card.spread, colours, at, buttons);
        return new vscode.Hover(cardMarkdown(value), plain.range);
      },
      // The hints left out of VS Code's diagnostics go to the server with the
      // request, as VS Code would send them, so it offers their quick fixes.
      provideCodeActions(document, range, context, token, next) {
        const hints = (near.get(document.uri.toString()) ?? []).filter((d) => d.range.intersection(range));
        return next(document, range, hints.length ? { ...context, diagnostics: [...context.diagnostics, ...hints] } : context, token);
      },
    },
  });
  context.subscriptions.push(
    vscode.commands.registerCommand(HOVER_COMMANDS.show, (folder: string, id: number, references: boolean) => showTerm(folder, id, references)),
    vscode.commands.registerCommand(HOVER_COMMANDS.settle, (folder: string, id: number, rec: string, others: string[]) => settleTerm(folder, id, rec, others)),
    look,
    vscode.window.onDidChangeVisibleTextEditors((editors) => editors.forEach(draw)),
    vscode.workspace.onDidCloseTextDocument((doc) => near.delete(doc.uri.toString())),
    { dispose: () => void client.stop() },
  );
  running = client;
  void client.start();
}
