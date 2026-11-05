// The conversation panel: a webview that shows the conversation, a Claude
// session behind it, and the snapshot of terms and decisions its hover cards use.

import * as vscode from "vscode";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import type { CanUseTool, PermissionResult } from "@anthropic-ai/claude-agent-sdk";
import { ClaudeSession, toolSummary } from "./core/session.ts";
import { FileResolver } from "./core/files.ts";
import { numbered, numberMessages, type Saved } from "./core/history.ts";
import { locate, readSnapshot, watchSnapshot } from "./core/snapshot.ts";
import type { Entry, FromWebview, MarkupSettings, Snapshot, ToWebview } from "./core/types.ts";

export const VIEW_TYPE = "hitm.conversation";
/** History is kept per project folder in global state, so it survives windows without a folder. */
const stateKey = (project: string) => `hitm.conversation:${project}`;
const MAX_ENTRIES = 400;



/**
 * The folder Claude works in: the window's first folder, else HITM_PROJECT. The
 * launch config sets HITM_PROJECT because VS Code will not open a folder in the
 * development window while another window has it open.
 */
function workspaceDir(): string | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? (process.env.HITM_PROJECT || undefined);
}

let output: vscode.OutputChannel | undefined;
function log(line: string): void {
  output ??= vscode.window.createOutputChannel("HITM");
  output.appendLine(`${new Date().toISOString()} ${line}`);
}

function settings(): MarkupSettings {
  const c = vscode.workspace.getConfiguration("hitm");
  return { ticketUrl: c.get("ticketUrl", ""), ticketPrefixes: c.get<string[]>("ticketPrefixes", []) };
}

export class ConversationPanel {
  static current: ConversationPanel | undefined;

  private readonly panel: vscode.WebviewPanel;
  private readonly context: vscode.ExtensionContext;
  private readonly folder = workspaceDir();
  private readonly cwd = this.folder ?? homedir();
  private readonly files = new FileResolver(this.cwd);
  private saved: Saved;
  private session!: ClaudeSession;
  private snapshot: Snapshot;
  private stopWatching?: () => void;
  private busy = false;
  private readonly disposables: vscode.Disposable[] = [];

  static show(context: vscode.ExtensionContext): void {
    if (ConversationPanel.current) {
      ConversationPanel.current.panel.reveal();
      return;
    }
    const panel = vscode.window.createWebviewPanel(VIEW_TYPE, "Conversation", vscode.ViewColumn.Beside, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, "dist")],
    });
    ConversationPanel.current = new ConversationPanel(panel, context);
  }

  /** Brings back a panel VS Code kept open across a restart. */
  static revive(panel: vscode.WebviewPanel, context: vscode.ExtensionContext): void {
    panel.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, "dist")],
    };
    ConversationPanel.current = new ConversationPanel(panel, context);
  }

  private constructor(panel: vscode.WebviewPanel, context: vscode.ExtensionContext) {
    this.panel = panel;
    this.context = context;
    this.saved = context.globalState.get<Saved>(stateKey(this.cwd)) ?? { sessionId: randomUUID(), started: false, entries: [] };
    numberMessages(this.saved);
    this.snapshot = this.emptySnapshot();
    this.session = this.newSession();
    panel.webview.html = this.html();
    panel.onDidDispose(() => this.dispose(), null, this.disposables);
    panel.webview.onDidReceiveMessage((m: FromWebview) => this.receive(m), null, this.disposables);
    vscode.workspace.onDidChangeConfiguration(
      (e) => {
        if (e.affectsConfiguration("hitm")) this.sendInit();
      },
      null,
      this.disposables,
    );
    void this.watch();
  }

  /** Starts a fresh conversation with a new session and an empty ledger. */
  async reset(): Promise<void> {
    this.session.close();
    this.saved = { sessionId: randomUUID(), started: false, entries: [] };
    await this.save();
    this.session = this.newSession();
    this.busy = false;
    this.post({ type: "clear" });
    await this.watch();
    this.panel.reveal();
  }

  private newSession(): ClaudeSession {
    const c = vscode.workspace.getConfiguration("hitm");
    return new ClaudeSession(
      {
        cwd: this.cwd,
        sessionId: this.saved.sessionId,
        started: this.saved.started,
        model: c.get("model") || undefined,
        permissionMode: (c.get("permissionMode") || undefined) as never,
        canUseTool: this.canUseTool,
      },
      {
        entry: (entry) => this.addEntry(entry),
        busy: (busy) => {
          this.busy = busy;
          this.post({ type: "busy", busy });
        },
        session: (id) => {
          const changed = id !== this.saved.sessionId;
          this.saved.sessionId = id;
          this.saved.started = true;
          void this.save();
          if (changed) void this.watch();
        },
      },
    );
  }

  /** Points the snapshot at this session's ledger and the project's term list. */
  private async watch(): Promise<void> {
    this.stopWatching?.();
    const id = this.saved.sessionId;
    const where = await locate(this.cwd, id);
    let last = "";
    const apply = (s: Snapshot) => {
      this.snapshot = { ...s, noFolder: !this.folder };
      this.post({ type: "snapshot", snapshot: this.snapshot });
      const line = `read ${s.terms.length} terms from ${where.terms}; ${s.decisions.length} decisions from ${where.decisions}`;
      if (line !== last) log((last = line));
    };
    log(`project ${this.cwd}${this.folder ? "" : " (no folder open, using the home folder)"}; session ${id}`);
    apply(await readSnapshot(id, this.cwd, where));
    this.stopWatching = watchSnapshot(id, this.cwd, where, apply);
  }

  private emptySnapshot(): Snapshot {
    return { sessionId: this.saved.sessionId, project: this.cwd, noFolder: !this.folder, terms: [], decisions: [] };
  }

  private addEntry(entry: Entry): Entry {
    if (numbered(entry)) {
      entry.n = this.saved.next ?? 1;
      this.saved.next = entry.n + 1;
    }
    this.saved.entries.push(entry);
    if (this.saved.entries.length > MAX_ENTRIES) this.saved.entries.splice(0, this.saved.entries.length - MAX_ENTRIES);
    void this.save();
    this.post({ type: "entry", entry });
    return entry;
  }

  private save(): Thenable<void> {
    return this.context.globalState.update(stateKey(this.cwd), this.saved);
  }

  private post(message: ToWebview): void {
    void this.panel.webview.postMessage(message);
  }

  private sendInit(): void {
    this.post({ type: "init", entries: this.saved.entries, snapshot: this.snapshot, settings: settings(), busy: this.busy });
  }

  private async receive(m: FromWebview): Promise<void> {
    switch (m.type) {
      case "ready":
        this.sendInit();
        return;
      case "send":
        if (!m.text.trim()) return;
        const { n } = this.addEntry({ id: randomUUID(), kind: "user", text: m.text });
        try {
          // Claude sees the number, so it can cite this message as [[M<n>]].
          await this.session.send(`[M${n}] ${m.text}`);
        } catch (err) {
          this.addEntry({ id: randomUUID(), kind: "error", text: `Could not start Claude: ${(err as Error).message}` });
          this.post({ type: "busy", busy: false });
        }
        return;
      case "interrupt":
        await this.session.interrupt();
        return;
      case "openUrl":
        if (/^https?:\/\//.test(m.url)) await vscode.env.openExternal(vscode.Uri.parse(m.url));
        return;
      case "openFile":
        await this.openFile(m.path, m.line);
        return;
      case "resolveFiles":
        this.post({ type: "files", found: await this.files.resolveAll(m.names.slice(0, 200)) });
        return;
    }
  }

  private async openFile(path: string, line?: number): Promise<void> {
    const full = path.startsWith("~/") ? join(homedir(), path.slice(2)) : isAbsolute(path) ? path : join(this.cwd, path);
    if (!existsSync(full)) {
      void vscode.window.showWarningMessage(`No such file: ${path}`);
      return;
    }
    const at = line ? new vscode.Position(Math.max(0, line - 1), 0) : undefined;
    await vscode.window.showTextDocument(vscode.Uri.file(full), {
      viewColumn: vscode.ViewColumn.One,
      selection: at ? new vscode.Range(at, at) : undefined,
    });
  }

  private readonly canUseTool: CanUseTool = async (toolName, input, { suggestions }) => {
    if (toolName === "AskUserQuestion") return askQuestions(input);
    const actions = ["Allow", ...(suggestions?.length ? ["Always allow"] : []), "Deny"];
    const choice = await vscode.window.showWarningMessage(
      `Claude wants to use ${toolName}`,
      { modal: true, detail: toolSummary(toolName, input) },
      ...actions,
    );
    if (choice === "Allow") return { behavior: "allow", updatedInput: input };
    if (choice === "Always allow") return { behavior: "allow", updatedInput: input, updatedPermissions: suggestions };
    return { behavior: "deny", message: "The user denied this in the conversation panel." };
  };

  private html(): string {
    const webview = this.panel.webview;
    const dist = vscode.Uri.joinPath(this.context.extensionUri, "dist");
    const script = webview.asWebviewUri(vscode.Uri.joinPath(dist, "webview.js"));
    const style = webview.asWebviewUri(vscode.Uri.joinPath(dist, "webview.css"));
    const nonce = randomBytes(16).toString("base64");
    const csp = [
      "default-src 'none'",
      `img-src ${webview.cspSource} data:`,
      `font-src ${webview.cspSource}`,
      // Mermaid writes its styles inline.
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `script-src 'nonce-${nonce}'`,
    ].join("; ");
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${style}">
<title>Conversation</title>
</head>
<body>
<header id="bar"></header>
<main id="log" aria-live="polite"></main>
<form id="composer">
  <textarea id="input" rows="3" placeholder="Message Claude. Enter sends, Shift+Enter adds a line."></textarea>
  <div class="actions"><button type="submit" id="send">Send</button><button type="button" id="stop" hidden>Stop</button></div>
</form>
<div id="card" role="tooltip" hidden></div>
<script nonce="${nonce}" src="${script}"></script>
</body>
</html>`;
  }

  private dispose(): void {
    ConversationPanel.current = undefined;
    this.session.close();
    this.stopWatching?.();
    for (const d of this.disposables) d.dispose();
  }
}

interface Question {
  question: string;
  header?: string;
  multiSelect?: boolean;
  options?: { label: string; description?: string }[];
}

/** Answers Claude's AskUserQuestion tool with VS Code quick picks. */
async function askQuestions(input: Record<string, unknown>): Promise<PermissionResult> {
  const questions = (input.questions as Question[] | undefined) ?? [];
  const answers: Record<string, string> = {};
  for (const q of questions) {
    const other = { label: "Other…", description: "Type your own answer" };
    const items = [...(q.options ?? []).map((o) => ({ label: o.label, description: o.description })), other];
    const picked = q.multiSelect
      ? await vscode.window.showQuickPick(items, { title: q.question, canPickMany: true, ignoreFocusOut: true })
      : await vscode.window.showQuickPick(items, { title: q.question, ignoreFocusOut: true }).then((p) => (p ? [p] : undefined));
    if (!picked?.length) return { behavior: "deny", message: "The user dismissed the question." };
    const labels: string[] = [];
    for (const p of picked) {
      if (p === other) {
        const typed = await vscode.window.showInputBox({ title: q.question, ignoreFocusOut: true });
        if (typed) labels.push(typed);
      } else labels.push(p.label);
    }
    answers[q.question] = labels.join(", ");
  }
  return { behavior: "allow", updatedInput: { ...input, answers } };
}
