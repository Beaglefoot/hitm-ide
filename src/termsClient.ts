// Starts the terms language server (src/termsServer.ts) for Markdown files:
// hover cards, go to definition and find references for the term list's words.
// Also underlines each near match across its whole text, as the conversation
// panel does: VS Code draws a hint only as three dots under its start, and an
// LSP server cannot say more, so the extension draws it from the hint itself.
// Another editor shows the hint its own way.

import * as vscode from "vscode";
import { LanguageClient, TransportKind, type ServerOptions } from "vscode-languageclient/node";

/** The server's hints at near matches: its own diagnostics, at the Hint level, coded "near". */
function isNearMatch(d: vscode.Diagnostic): boolean {
  const code = typeof d.code === "object" ? d.code.value : d.code;
  return d.source === "terms" && code === "near" && d.severity === vscode.DiagnosticSeverity.Hint;
}

/** A dotted underline across the whole near match, in the editor's hint colour, as the panel draws it. */
function underlineNearMatches(context: vscode.ExtensionContext): void {
  const look = vscode.window.createTextEditorDecorationType({
    borderStyle: "none none dotted none",
    borderWidth: "0 0 1px 0",
    borderColor: new vscode.ThemeColor("editorHint.foreground"),
  });
  const draw = (editor: vscode.TextEditor) =>
    editor.setDecorations(look, vscode.languages.getDiagnostics(editor.document.uri).filter(isNearMatch).map((d) => d.range));
  context.subscriptions.push(
    look,
    vscode.languages.onDidChangeDiagnostics(({ uris }) => {
      const changed = new Set(uris.map((u) => u.toString()));
      for (const editor of vscode.window.visibleTextEditors) if (changed.has(editor.document.uri.toString())) draw(editor);
    }),
    vscode.window.onDidChangeVisibleTextEditors((editors) => editors.forEach(draw)),
  );
  vscode.window.visibleTextEditors.forEach(draw);
}

export function registerTermsServer(context: vscode.ExtensionContext): void {
  const module = vscode.Uri.joinPath(context.extensionUri, "dist", "termsServer.cjs").fsPath;
  const server: ServerOptions = {
    run: { module, transport: TransportKind.stdio },
    debug: { module, transport: TransportKind.stdio, options: { execArgv: ["--nolazy", "--inspect=6011"] } },
  };
  const client = new LanguageClient("hitm.terms", "HITM terms", server, {
    documentSelector: [{ scheme: "file", language: "markdown" }],
  });
  context.subscriptions.push({ dispose: () => void client.stop() });
  underlineNearMatches(context);
  void client.start();
}
