// The pages HITM's webviews load: the conversation page both panels share, and the
// list page the sidebar and the outline view share.

import * as vscode from "vscode";
import { randomBytes } from "node:crypto";

export function webviewOptions(extensionUri: vscode.Uri): vscode.WebviewOptions & vscode.WebviewPanelOptions {
  return {
    enableScripts: true,
    retainContextWhenHidden: true,
    // Cmd+F opens VS Code's find widget over the page.
    enableFindWidget: true,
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
  <div id="complete" role="listbox" aria-label="Completions" hidden></div>
  <div class="input-wrap">
    <div id="input-marks" aria-hidden="true" inert></div>
    <textarea id="input" rows="3" aria-autocomplete="list" aria-controls="complete" placeholder="Message Claude. Enter sends, Shift+Enter adds a line."></textarea>
  </div>
  <div class="actions"><button type="submit" id="send">Send</button><button type="button" id="stop" title="Stop Claude (Ctrl+C, or Esc in the message box)" hidden>Stop</button></div>
</form>
<div id="selection-actions" hidden><button type="button" id="discuss" hidden></button><button type="button" id="propose" class="secondary" hidden title="Propose a term with the selected word: asks the idea it names and the term to recommend, then files it in the term list">Propose term</button></div>
<div id="card" role="tooltip" hidden></div>
<script type="module" nonce="${nonce}" src="${script}"></script>
</body>
</html>`;
}

/** A list page, such as the sidebar or the outline: one script, the card styles and the list styles. Sets the webview's options to match. */
export function listPageHtml(webview: vscode.Webview, extensionUri: vscode.Uri, script: string, title: string): string {
  const dist = vscode.Uri.joinPath(extensionUri, "dist");
  webview.options = { enableScripts: true, localResourceRoots: [dist] };
  const nonce = randomBytes(16).toString("base64");
  const csp = [
    "default-src 'none'",
    `font-src ${webview.cspSource}`,
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${nonce}'`,
  ].join("; ");
  const uri = (name: string) => webview.asWebviewUri(vscode.Uri.joinPath(dist, name));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${uri("webview.css")}">
<link rel="stylesheet" href="${uri("sidebar.css")}">
<title>${title}</title>
</head>
<body>
<div id="lists" role="tree"></div>
<div id="card" role="tooltip" hidden></div>
<script nonce="${nonce}" src="${uri(script)}"></script>
</body>
</html>`;
}
