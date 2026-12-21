// The conversation outline: a view in the Explorer, where VS Code's own Outline
// sits, shown while the conversation panel or a session open read-only is the
// active tab, and the same outline
// as a quick pick on Go to Symbol in Editor (Cmd+Shift+O). VS Code's Outline cannot
// be fed from a webview, so HITM has its own.

import * as vscode from "vscode";
import { HOVER_COMMANDS } from "./core/hoverCard.ts";
import { outline } from "./core/outline.ts";
import { phaseTitle, type CodeNamesMessage, type FromOutline, type OutlineItem, type OutlinePhase, type ToOutline } from "./core/types.ts";
import { listedChanged, type Listed } from "./listed.ts";
import { ConversationPanel, listedPanel, openProjectFile, settings } from "./panel.ts";
import { askRenameTerm, codeNamesOfTerm, showRef, showTerm } from "./termsClient.ts";
import { editorThemes } from "./theme.ts";
import { showTicketGraph } from "./ticketGraph.ts";
import { tickets } from "./tickets.ts";
import { listPageHtml } from "./webviewHtml.ts";

export const OUTLINE_VIEW = "hitm.outline";

function phasesOf(panel: Listed): OutlinePhase[] {
  return outline(panel.history, panel.snapshot, settings(), panel.sides, (key) => tickets.confirmed(key));
}

class OutlineView implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private readonly context: vscode.ExtensionContext;

  constructor(context: vscode.ExtensionContext) {
    this.context = context;
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.html = listPageHtml(view.webview, this.context.extensionUri, "outline.js", "Conversation Outline");
    view.webview.onDidReceiveMessage((m: FromOutline) => this.receive(m));
    // A hidden view drops its page; it asks again with "ready" when shown.
    view.onDidDispose(() => (this.view = undefined));
    view.onDidChangeVisibility(() => this.post());
  }

  post(): void {
    if (!this.view?.visible) return;
    const panel = listedPanel();
    const message: ToOutline = {
      type: "state",
      open: Boolean(panel),
      // Only the main conversation labels its turns; a session gets labels once continued.
      unlabelled: panel instanceof ConversationPanel ? "Not labelled yet" : "Not labelled",
      phases: panel ? phasesOf(panel) : [],
      snapshot: panel?.snapshot ?? { sessionId: "", project: "", terms: [], decisions: [] },
      sides: panel?.sides ?? [],
      tickets: tickets.cards(),
      fetchCost: tickets.fetchCost(),
      ticketUrl: settings().ticketUrl,
      termColors: editorThemes.termColors(),
    };
    void this.view.webview.postMessage(message);
  }

  private async receive(m: FromOutline): Promise<void> {
    const panel = listedPanel();
    switch (m.type) {
      case "ready":
        return this.post();
      case "revealEntry":
        panel?.revealEntry(m.entryId, m.side);
        return;
      case "openSide":
        panel?.openSide(m.id);
        return;
      case "showTerm":
        if (panel) await showTerm(panel.snapshot.project, m.id, m.references);
        return;
      case "showRef":
        if (panel) await showRef(panel.snapshot.project, m.kind, m.key, m.references);
        return;
      case "renameTerm":
        if (panel) await askRenameTerm(panel.snapshot.project, m.id);
        return;
      case "codeNames":
        if (panel) void this.view?.webview.postMessage({ type: "codeNames", id: m.id, names: await codeNamesOfTerm(panel.snapshot.project, m.id) } satisfies CodeNamesMessage);
        return;
      case "send":
        // What a card sends: `/dec N …` or `/terms N …`, run against the conversation's ledger.
        if (panel) await panel.run(m.text);
        return;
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
      case "goToOrigin":
        await vscode.commands.executeCommand(HOVER_COMMANDS.origin, m.origin);
        return;
      case "openFile":
        // A link in a card, such as a promoted decision's ADR.
        await openProjectFile(panel?.snapshot.project ?? "", m.path, m.line);
        return;
    }
  }
}

interface Pick extends vscode.QuickPickItem {
  entryId?: string;
  side?: number;
}

/** What an item's quick pick row says after its key: the question, the term, the ticket's title, the passage. */
function itemText(panel: Listed, i: OutlineItem): string | undefined {
  const id = Number(i.key.slice(1));
  if (i.kind === "side") return panel.sides.find((s) => s.id === id)?.quote.replace(/\s+/g, " ");
  if (i.kind === "decision") return panel.snapshot.decisions.find((d) => d.id === id)?.text;
  if (i.kind === "ticket") return tickets.get(i.key)?.title?.value;
  const t = panel.snapshot.terms.find((x) => x.id === id);
  return t?.status === "settled" ? t.term : t?.rec || t?.idea;
}

const ICONS = { decision: "$(question)", term: "$(symbol-key)", ticket: "$(issues)", side: "$(comment-discussion)" };

/** The outline as a quick pick: phases as separators, messages and what they brought in as items. */
async function goToOutline(): Promise<void> {
  const panel = listedPanel();
  if (!panel) return;
  const items: Pick[] = [];
  for (const p of phasesOf(panel)) {
    items.push({ label: phaseTitle(p.phase), kind: vscode.QuickPickItemKind.Separator });
    for (const m of p.messages) {
      items.push({ label: `$(comment) M${m.n}`, description: m.text, entryId: m.entryId });
      for (const i of m.items) {
        const side = i.kind === "side" ? Number(i.key.slice(1)) : undefined;
        items.push({ label: `${ICONS[i.kind]} ${i.key}`, description: itemText(panel, i), entryId: i.entryId, ...(side ? { side } : {}) });
      }
    }
  }
  const picked = await vscode.window.showQuickPick(items, { title: "Conversation outline", matchOnDescription: true, placeHolder: "Go to a message, decision, term, ticket or side discussion" });
  if (picked?.entryId) panel.revealEntry(picked.entryId, picked.side);
}

export function registerOutline(context: vscode.ExtensionContext): void {
  const view = new OutlineView(context);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(OUTLINE_VIEW, view),
    vscode.commands.registerCommand("hitm.goToOutline", goToOutline),
    ConversationPanel.changed.event(() => view.post()),
    editorThemes.onDidChange(() => view.post()),
    listedChanged.event(() => view.post()),
    tickets.onDidChange(() => view.post()),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("hitm")) view.post();
    }),
  );
}
