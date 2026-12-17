// The ticket graph: one panel showing a ticket's links two hops out, drawn from
// the records alone. Opening it fetches nothing; Expand on a stub fetches that one,
// and List children on an epic lists its children.

import * as vscode from "vscode";
import { randomBytes } from "node:crypto";
import { tickets } from "./tickets.ts";
import { HOVER_COMMANDS } from "./core/hoverCard.ts";
import type { FromGraph, ToGraph } from "./core/types.ts";

const VIEW_TYPE = "hitm.ticketGraph";

let current: { panel: vscode.WebviewPanel; center: string } | undefined;

function post(): void {
  if (!current) return;
  const message: ToGraph = {
    type: "graph",
    center: current.center,
    tickets: tickets.cards(),
    fetchCost: tickets.fetchCost(),
    ticketUrl: vscode.workspace.getConfiguration("hitm").get<string>("ticketUrl", ""),
  };
  void current.panel.webview.postMessage(message);
}

export function showTicketGraph(context: vscode.ExtensionContext, key: string): void {
  if (current) {
    current.center = key;
    current.panel.title = `Tickets: ${key}`;
    current.panel.reveal();
    post();
    return;
  }
  const dist = vscode.Uri.joinPath(context.extensionUri, "dist");
  const panel = vscode.window.createWebviewPanel(VIEW_TYPE, `Tickets: ${key}`, vscode.ViewColumn.Beside, {
    enableScripts: true,
    retainContextWhenHidden: true,
    localResourceRoots: [dist],
  });
  current = { panel, center: key };
  const webview = panel.webview;
  const nonce = randomBytes(16).toString("base64");
  const csp = [
    "default-src 'none'",
    `img-src ${webview.cspSource} data:`,
    `font-src ${webview.cspSource}`,
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${nonce}'`,
  ].join("; ");
  webview.html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${webview.asWebviewUri(vscode.Uri.joinPath(dist, "graph.css"))}">
<title>Tickets</title>
</head>
<body>
<header id="head"></header>
<main id="graph"></main>
<aside id="card" hidden></aside>
<p class="legend">Colour shows the status. A dashed box is known only from a neighbour: its own links are not fetched. Click a box for its card; click a +N box to show those children.</p>
<script nonce="${nonce}" src="${webview.asWebviewUri(vscode.Uri.joinPath(dist, "graph.js"))}"></script>
</body>
</html>`;
  const changes = tickets.onDidChange(post);
  panel.onDidDispose(() => {
    changes.dispose();
    current = undefined;
  });
  webview.onDidReceiveMessage(async (m: FromGraph) => {
    switch (m.type) {
      case "ready":
        post();
        return;
      case "fetch":
        await tickets.fetch(m.key);
        return;
      case "listChildren":
        await tickets.listChildren(m.key);
        return;
      case "center":
        if (current) {
          current.center = m.key;
          current.panel.title = `Tickets: ${m.key}`;
          post();
        }
        return;
      case "openUrl":
        if (/^https?:\/\//.test(m.url)) await vscode.env.openExternal(vscode.Uri.parse(m.url));
        return;
      case "goToOrigin":
        await vscode.commands.executeCommand(HOVER_COMMANDS.origin, m.origin);
        return;
    }
  });
}
