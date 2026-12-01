// Starts the terms language server (src/termsServer.ts) for Markdown files:
// hover cards, go to definition and find references for the term list's words.

import * as vscode from "vscode";
import { LanguageClient, TransportKind, type ServerOptions } from "vscode-languageclient/node";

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
  void client.start();
}
