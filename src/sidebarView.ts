// The HITM sidebar: one webview showing a conversation's decisions, the project's
// ADRs (those the conversation cites first), the project's terms, the tickets the
// conversation cites and its side discussions. It lists the conversation whose
// panel was last active: the main one, or a session open read-only. Its hover cards
// are the conversation's own; answers and settled terms run through that panel, so
// in the main conversation they show as if typed there. When a file's tab has the
// focus instead, it shows what that file holds, and nothing of the conversation
// (P96): its terms, ADRs, document references and tickets, as the terms server
// reads them, counted as the index counts them.

import { basename, dirname } from "node:path";
import * as vscode from "vscode";
import { HOVER_COMMANDS } from "./core/hoverCard.ts";
import type { FileSection } from "./core/fileItems.ts";
import { adrRows, ticketRows, unmentionedTickets, whereRaised } from "./core/lists.ts";
import { documents } from "./documents.ts";
import type { CodeNamesMessage, FromSidebar, ToSidebar } from "./core/types.ts";
import { conversationFocused, listedChanged } from "./listed.ts";
import { ConversationPanel, listedPanel, openProjectFile, settings } from "./panel.ts";
import { askRenameTerm, codeNamesOfTerm, fileItemsOf, showRef, showTerm, termsChanged } from "./termsClient.ts";
import { editorThemes } from "./theme.ts";
import { showTicketGraph } from "./ticketGraph.ts";
import { tickets } from "./tickets.ts";
import { listPageHtml } from "./webviewHtml.ts";

export const SIDEBAR_VIEW = "hitm.sidebar";


class SidebarView implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private readonly context: vscode.ExtensionContext;
  /** The file shown, while a file's tab has the focus; undefined while a conversation's has it. */
  file?: vscode.Uri;
  /** Each post's number: a post whose file items come late is dropped for a newer one. */
  private posts = 0;
  private retry?: ReturnType<typeof setTimeout>;
  /** The file already asked for again, so a file the server never has is not asked forever. */
  private retried?: string;

  constructor(context: vscode.ExtensionContext) {
    this.context = context;
  }

  /**
   * A file's tab got the focus: the sidebar shows that file. Focus moving to the
   * sidebar itself, or to a tab that is neither a file nor a conversation, leaves
   * what is shown.
   */
  focused(editor: vscode.TextEditor | undefined): void {
    if (!editor || editor.document.uri.scheme !== "file") return;
    if (editor.document.uri.toString() === this.file?.toString()) return;
    this.file = editor.document.uri;
    void this.post();
  }

  /** A conversation's tab got the focus: the sidebar shows its lists. */
  conversationFocused(): void {
    if (!this.file) return;
    this.file = undefined;
    void this.post();
  }

  /** A tab closed: once the shown file's last tab is gone, the focused file's, else the conversation. */
  tabsChanged(): void {
    if (!this.file) return;
    const shown = this.file.toString();
    const open = vscode.window.tabGroups.all.some((g) => g.tabs.some((t) => t.input instanceof vscode.TabInputText && t.input.uri.toString() === shown));
    if (open) return;
    const active = vscode.window.activeTextEditor?.document.uri;
    this.file = active?.scheme === "file" ? active : undefined;
    void this.post();
  }

  /** What the file holds, from the terms server; null without a file. */
  private async fileSection(): Promise<FileSection | null> {
    const file = this.file;
    if (!file) return null;
    const items = await fileItemsOf(file.toString());
    if (!items && this.retried !== file.toString()) {
      // Just opened, or the server just started: it may not have the file yet. Once.
      this.retried = file.toString();
      clearTimeout(this.retry);
      this.retry = setTimeout(() => void this.post(), 1000);
    }
    const held = items ?? { terms: [], documents: [], tickets: [] };
    const unmentioned = unmentionedTickets(
      tickets.all(),
      held.tickets.map((t) => t.key),
    );
    return { path: file.fsPath, name: basename(file.fsPath), folder: dirname(file.fsPath), ...held, unmentioned };
  }

  /** The folder terms are asked in: the shown file's project, else the listed conversation's. */
  private folder(): string | undefined {
    return (this.file && dirname(this.file.fsPath)) ?? listedPanel()?.snapshot.project;
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.html = listPageHtml(view.webview, this.context.extensionUri, "sidebar.js", "HITM");
    view.webview.onDidReceiveMessage((m: FromSidebar) => this.receive(m));
    // A hidden view drops its page; it asks again with "ready" when shown.
    view.onDidDispose(() => (this.view = undefined));
  }

  async post(): Promise<void> {
    if (!this.view) return;
    const n = ++this.posts;
    const file = await this.fileSection();
    if (n !== this.posts || !this.view) return;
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
      file,
    };
    void this.view.webview.postMessage(message);
  }

  private async receive(m: FromSidebar): Promise<void> {
    const panel = listedPanel();
    switch (m.type) {
      case "ready":
        return void this.post();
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
      case "showTerm": {
        const folder = this.folder();
        if (folder) await showTerm(folder, m.id, m.references);
        return;
      }
      case "showRef": {
        const folder = this.folder();
        if (folder) await showRef(folder, m.kind, m.key, m.references);
        return;
      }
      case "renameTerm": {
        const folder = this.folder();
        if (folder) await askRenameTerm(folder, m.id);
        return;
      }
      case "codeNames": {
        const folder = this.folder();
        if (folder) void this.view?.webview.postMessage({ type: "codeNames", id: m.id, names: await codeNamesOfTerm(folder, m.id) } satisfies CodeNamesMessage);
        return;
      }
      case "goToOrigin":
        await vscode.commands.executeCommand(HOVER_COMMANDS.origin, m.origin);
        return;
      case "openFile":
        // An ADR's row or a link in its card: the decision file, which has a full
        // path; a row of the file's section: the file, at the item's first place.
        await openProjectFile(this.folder() ?? "", m.path, m.line);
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
  sidebar.focused(vscode.window.activeTextEditor);
  // The file's items change as it is edited: asked again once typing pauses.
  let typing: ReturnType<typeof setTimeout> | undefined;
  const edited = (doc: vscode.TextDocument) => {
    if (doc.uri.toString() !== sidebar.file?.toString()) return;
    clearTimeout(typing);
    typing = setTimeout(() => void sidebar.post(), 500);
  };
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor((e) => sidebar.focused(e)),
    conversationFocused.event(() => sidebar.conversationFocused()),
    vscode.window.tabGroups.onDidChangeTabs(() => sidebar.tabsChanged()),
    vscode.workspace.onDidChangeTextDocument((e) => edited(e.document)),
    termsChanged.event(() => void sidebar.post()),
    { dispose: () => clearTimeout(typing) },
    vscode.window.registerWebviewViewProvider(SIDEBAR_VIEW, sidebar),
    ConversationPanel.changed.event(() => void sidebar.post()),
    listedChanged.event(() => void sidebar.post()),
    tickets.onDidChange(() => void sidebar.post()),
    documents.onDidChange(() => void sidebar.post()),
    editorThemes.onDidChange(() => void sidebar.post()),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("hitm")) void sidebar.post();
    }),
  );
}
