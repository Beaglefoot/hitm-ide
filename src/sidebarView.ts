// The HITM sidebar: one webview showing the open conversation's decisions, the
// project's terms and the tickets the conversation cites. Its hover cards are the
// conversation's own; answers and settled terms run through the panel, so they
// show in the conversation as if typed there.

import * as vscode from "vscode";
import { randomBytes } from "node:crypto";
import { ticketRows, unmentionedTickets, whereRaised } from "./core/lists.ts";
import type { FromSidebar, ToSidebar } from "./core/types.ts";
import { ConversationPanel, settings } from "./panel.ts";
import { tickets } from "./tickets.ts";

export const SIDEBAR_VIEW = "hitm.sidebar";

class SidebarView implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private readonly context: vscode.ExtensionContext;

  constructor(context: vscode.ExtensionContext) {
    this.context = context;
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    const dist = vscode.Uri.joinPath(this.context.extensionUri, "dist");
    const webview = view.webview;
    webview.options = { enableScripts: true, localResourceRoots: [dist] };
    const nonce = randomBytes(16).toString("base64");
    const csp = [
      "default-src 'none'",
      `font-src ${webview.cspSource}`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `script-src 'nonce-${nonce}'`,
    ].join("; ");
    const css = (name: string) => webview.asWebviewUri(vscode.Uri.joinPath(dist, name));
    webview.html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${css("webview.css")}">
<link rel="stylesheet" href="${css("sidebar.css")}">
<title>HITM</title>
</head>
<body>
<div id="lists" role="tree"></div>
<div id="card" role="tooltip" hidden></div>
<script nonce="${nonce}" src="${webview.asWebviewUri(vscode.Uri.joinPath(dist, "sidebar.js"))}"></script>
</body>
</html>`;
    webview.onDidReceiveMessage((m: FromSidebar) => this.receive(m));
    // A hidden view drops its page; it asks again with "ready" when shown.
    view.onDidDispose(() => (this.view = undefined));
  }

  post(): void {
    if (!this.view) return;
    const panel = ConversationPanel.current;
    const cited = panel ? ticketRows(tickets.all().values(), panel.sessions).map((r) => r.key) : [];
    const message: ToSidebar = {
      type: "state",
      open: Boolean(panel),
      snapshot: panel?.snapshot ?? { sessionId: "", project: "", terms: [], decisions: [] },
      ticketKeys: cited,
      unmentionedKeys: unmentionedTickets(tickets.all(), cited),
      tickets: tickets.cards(),
      fetchCost: tickets.fetchCost(),
      ticketUrl: settings().ticketUrl,
    };
    void this.view.webview.postMessage(message);
  }

  private async receive(m: FromSidebar): Promise<void> {
    const panel = ConversationPanel.current;
    switch (m.type) {
      case "ready":
        return this.post();
      case "openConversation":
        ConversationPanel.show(this.context);
        return;
      case "send":
        // What a card sends: `/dec N …`, run as if typed in the conversation.
        if (panel) await panel.run(m.text);
        return;
      case "fetchTicket":
        await tickets.fetch(m.key);
        return;
      case "ticketGraph":
        panel?.showTicketGraph(m.key);
        return;
      case "openUrl":
        if (/^https?:\/\//.test(m.url)) await vscode.env.openExternal(vscode.Uri.parse(m.url));
        return;
      case "revealDecision": {
        const d = panel?.snapshot.decisions.find((x) => x.id === m.id);
        if (!panel || !d) return;
        const at = whereRaised(panel.history, d);
        if (at) panel.revealEntry(at);
        else panel.reveal();
        return;
      }
      case "revealTicket": {
        if (!panel) return;
        const mine = (tickets.get(m.key)?.cited ?? []).filter((c) => panel.sessions.has(c.session));
        const last = mine[mine.length - 1];
        if (!last) panel.reveal();
        else if (last.side) panel.openSide(last.side);
        else panel.revealEntry(last.entry);
        return;
      }
    }
  }
}

export function registerSidebar(context: vscode.ExtensionContext): void {
  const sidebar = new SidebarView(context);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(SIDEBAR_VIEW, sidebar),
    ConversationPanel.changed.event(() => sidebar.post()),
    tickets.onDidChange(() => sidebar.post()),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("hitm")) sidebar.post();
    }),
  );
}
