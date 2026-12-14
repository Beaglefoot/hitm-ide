// The HITM sidebar: one webview showing a conversation's decisions, the project's
// ADRs (those the conversation cites first), the project's terms, the tickets the
// conversation cites and its side discussions. It lists the conversation whose
// panel was last active: the main one, or a session open read-only. Its hover cards
// are the conversation's own; answers and settled terms run through that panel, so
// in the main conversation they show as if typed there.

import * as vscode from "vscode";
import { adrRows, ticketRows, unmentionedTickets, whereRaised } from "./core/lists.ts";
import { documents } from "./documents.ts";
import type { CodeNamesMessage, FromSidebar, ToSidebar } from "./core/types.ts";
import { listedChanged } from "./listed.ts";
import { ConversationPanel, listedPanel, openProjectFile, settings } from "./panel.ts";
import { codeNamesOfTerm, showTerm } from "./termsClient.ts";
import { editorThemes } from "./theme.ts";
import { showTicketGraph } from "./ticketGraph.ts";
import { tickets } from "./tickets.ts";
import { listPageHtml } from "./webviewHtml.ts";

export const SIDEBAR_VIEW = "hitm.sidebar";


class SidebarView implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private readonly context: vscode.ExtensionContext;

  constructor(context: vscode.ExtensionContext) {
    this.context = context;
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.html = listPageHtml(view.webview, this.context.extensionUri, "sidebar.js", "HITM");
    view.webview.onDidReceiveMessage((m: FromSidebar) => this.receive(m));
    // A hidden view drops its page; it asks again with "ready" when shown.
    view.onDidDispose(() => (this.view = undefined));
  }

  post(): void {
    if (!this.view) return;
    const panel = listedPanel();
    const cited = panel ? ticketRows(tickets.all().values(), panel.sessions).map((r) => r.key) : [];
    const decisionFiles = documents.items.filter((i) => i.decision);
    const message: ToSidebar = {
      type: "state",
      open: Boolean(panel),
      title: panel?.listTitle ?? "",
      snapshot: panel?.snapshot ?? { sessionId: "", project: "", terms: [], decisions: [] },
      ticketKeys: cited,
      unmentionedKeys: unmentionedTickets(tickets.all(), cited),
      adrs: panel ? adrRows(panel.history, decisionFiles) : { cited: [], uncited: [] },
      decisionFiles,
      sides: panel?.sides ?? [],
      tickets: tickets.cards(),
      fetchCost: tickets.fetchCost(),
      ticketUrl: settings().ticketUrl,
      termColors: editorThemes.termColors(),
    };
    void this.view.webview.postMessage(message);
  }

  private async receive(m: FromSidebar): Promise<void> {
    const panel = listedPanel();
    switch (m.type) {
      case "ready":
        return this.post();
      case "openConversation":
        ConversationPanel.show(this.context);
        return;
      case "send":
        // What a card sends: `/dec N …`, run against the listed conversation's ledger.
        if (panel) await panel.run(m.text);
        return;
      case "openSide":
        panel?.openSide(m.id);
        return;
      case "showTerm":
        if (panel) await showTerm(panel.snapshot.project, m.id, m.references);
        return;
      case "codeNames":
        if (panel) void this.view?.webview.postMessage({ type: "codeNames", id: m.id, names: await codeNamesOfTerm(panel.snapshot.project, m.id) } satisfies CodeNamesMessage);
        return;
      case "openFile":
        // An ADR's row or a link in its card: the decision file, which has a full path.
        await openProjectFile(panel?.snapshot.project ?? "", m.path, m.line);
        return;
      case "revealEntry":
        panel?.revealEntry(m.entryId);
        return;
      case "revealSide": {
        const s = panel?.sides.find((x) => x.id === m.id);
        if (panel && s) panel.revealEntry(s.anchorId, s.id);
        return;
      }
      case "fetchTicket":
        await tickets.fetch(m.key);
        return;
      case "listChildren":
        await tickets.listChildren(m.key);
        return;
      case "ticketGraph":
        showTicketGraph(this.context, m.key);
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
    listedChanged.event(() => sidebar.post()),
    tickets.onDidChange(() => sidebar.post()),
    documents.onDidChange(() => sidebar.post()),
    editorThemes.onDidChange(() => sidebar.post()),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("hitm")) sidebar.post();
    }),
  );
}
