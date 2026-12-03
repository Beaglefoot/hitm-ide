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

import * as vscode from "vscode";
import { LanguageClient, TransportKind, type ServerOptions } from "vscode-languageclient/node";

/** The server's hints at near matches: its own diagnostics, at the Hint level, coded "near". */
function isNearMatch(d: vscode.Diagnostic): boolean {
  const code = typeof d.code === "object" ? d.code.value : d.code;
  return d.source === "terms" && code === "near" && d.severity === vscode.DiagnosticSeverity.Hint;
}

export function registerTermsServer(context: vscode.ExtensionContext): void {
  const module = vscode.Uri.joinPath(context.extensionUri, "dist", "termsServer.cjs").fsPath;
  const server: ServerOptions = {
    run: { module, transport: TransportKind.stdio },
    debug: { module, transport: TransportKind.stdio, options: { execArgv: ["--nolazy", "--inspect=6011"] } },
  };

  /** The near-match hints of each document, by its URI, as the server last sent them. */
  const near = new Map<string, vscode.Diagnostic[]>();
  const look = vscode.window.createTextEditorDecorationType({
    borderStyle: "none none dotted none",
    borderWidth: "0 0 1px 0",
    borderColor: new vscode.ThemeColor("editorHint.foreground"),
  });
  const draw = (editor: vscode.TextEditor) =>
    editor.setDecorations(
      look,
      (near.get(editor.document.uri.toString()) ?? []).map((d) => ({ range: d.range, hoverMessage: d.message })),
    );

  const client = new LanguageClient("hitm.terms", "HITM terms", server, {
    documentSelector: [{ scheme: "file", language: "markdown" }],
    middleware: {
      handleDiagnostics(uri, diagnostics, next) {
        near.set(uri.toString(), diagnostics.filter(isNearMatch));
        next(uri, diagnostics.filter((d) => !isNearMatch(d)));
        for (const editor of vscode.window.visibleTextEditors) if (editor.document.uri.toString() === uri.toString()) draw(editor);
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
    look,
    vscode.window.onDidChangeVisibleTextEditors((editors) => editors.forEach(draw)),
    vscode.workspace.onDidCloseTextDocument((doc) => near.delete(doc.uri.toString())),
    { dispose: () => void client.stop() },
  );
  void client.start();
}
