// The page both panels load: the main conversation and side discussions share it.

import * as vscode from "vscode";
import { randomBytes } from "node:crypto";

export function webviewOptions(extensionUri: vscode.Uri): vscode.WebviewOptions & vscode.WebviewPanelOptions {
  return {
    enableScripts: true,
    retainContextWhenHidden: true,
    localResourceRoots: [vscode.Uri.joinPath(extensionUri, "dist")],
  };
}

export function webviewHtml(webview: vscode.Webview, extensionUri: vscode.Uri, title: string): string {
  const dist = vscode.Uri.joinPath(extensionUri, "dist");
  const script = webview.asWebviewUri(vscode.Uri.joinPath(dist, "webview.js"));
  const style = webview.asWebviewUri(vscode.Uri.joinPath(dist, "webview.css"));
  const nonce = randomBytes(16).toString("base64");
  const csp = [
    "default-src 'none'",
    `img-src ${webview.cspSource} data:`,
    `font-src ${webview.cspSource}`,
    // Mermaid writes its styles inline.
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    // The page loads its chunks (code fence grammars) from dist; Shiki's regex
    // engine is WebAssembly.
    `script-src 'nonce-${nonce}' ${webview.cspSource} 'wasm-unsafe-eval'`,
  ].join("; ");
  const safeTitle = title.replace(/[<&"]/g, "");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${style}">
<title>${safeTitle}</title>
</head>
<body>
<header id="bar"></header>
<div id="sidebar" hidden></div>
<main id="log" aria-live="polite"></main>
<div id="attachments" hidden></div>
<form id="composer">
  <textarea id="input" rows="3" placeholder="Message Claude. Enter sends, Shift+Enter adds a line."></textarea>
  <div class="actions"><button type="submit" id="send">Send</button><button type="button" id="stop" title="Stop Claude (Ctrl+C, or Esc in the message box)" hidden>Stop</button></div>
</form>
<button type="button" id="discuss" hidden></button>
<div id="card" role="tooltip" hidden></div>
<script type="module" nonce="${nonce}" src="${script}"></script>
</body>
</html>`;
}
