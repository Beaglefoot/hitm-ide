// The conversation panel: a webview that shows the main conversation, a Claude
// session behind it, and the snapshot of terms and decisions its hover cards use.
// It also owns the side discussions' saved state; each one shows in a SidePanel.

import * as vscode from "vscode";
import { HOVER_COMMANDS } from "./core/hoverCard.ts";
import { randomUUID } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import type { CanUseTool, PermissionResult } from "@anthropic-ai/claude-agent-sdk";
import { toolSummary } from "./core/activity.ts";
import { toolCall } from "./toolCalls.ts";
import { ask, ClaudeSession, forkSession, type ContextUsage } from "./core/session.ts";
import { handleCommand, isNewConversation, isResume, parseCommand, typedCommand } from "./core/commands.ts";
import { openInTerminal } from "./terminalCommand.ts";
import { FileResolver } from "./core/files.ts";
import { adrFile } from "./core/documentStore.ts";
import type { Completion } from "./core/complete.ts";
import { commandsFor } from "./completion.ts";
import { startModel } from "./core/models.ts";
import { ModelPick, modelSetting } from "./modelPick.ts";
import { findTickets, ticketMentions } from "./core/markup.ts";
import { KEY, quoteAround } from "./core/tickets.ts";
import { messageGists, numberEntry, numberMessages, parseMessageKey, replaceEntry, type Saved } from "./core/history.ts";
import { labelPrompt, parseLabels, turns } from "./core/outline.ts";
import { attachmentText, digest, formatTokens, sideInfo, tokens, type Side } from "./core/side.ts";
import { ensureLedger, locate, readSnapshot, watchSnapshot } from "./core/snapshot.ts";
import type { Activity, Attachment, Costs, Entry, FromWebview, MarkupSettings, MessageGist, SideInfo, SideMode, Snapshot, ToWebview } from "./core/types.ts";
import { Conversations } from "./conversations.ts";
import { activated, closed, lastActive, type Listed } from "./listed.ts";
import { SidePanel, type SideOwner } from "./sidePanel.ts";
import { showTicketGraph } from "./ticketGraph.ts";
import { askRenameTerm, codeNamesOfTerm, setCardLook, showRef, showTerm } from "./termsClient.ts";
import { askProposeTerm, proposedNote } from "./proposeTerm.ts";
import { editorThemes } from "./theme.ts";
import { issueContextOf, tickets } from "./tickets.ts";
import { documents } from "./documents.ts";
import { termIndex } from "./termIndex.ts";
import { webviewHtml, webviewOptions } from "./webviewHtml.ts";

export const VIEW_TYPE = "hitm.conversation";
/** How long after a command its panel asks for the focus again: once the command palette has closed. */
const FOCUS_AFTER_COMMAND_MS = 150;
const MAX_ENTRIES = 400;
/** Turns labelled in one call to the summary model. */
const LABEL_BATCH = 20;

/**
 * The folder Claude works in: the window's first folder, else HITM_PROJECT. VS
 * Code will not open a folder in the development window while another window has
 * it open, so the launch config opens .vscode/dev.code-workspace, which it does
 * open, and sets HITM_PROJECT for a window started without it.
 */
export function workspaceDir(): string | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? (process.env.HITM_PROJECT || undefined);
}

/** The folder Claude works in, or the home folder when the window has none. */
export const projectDir = () => workspaceDir() ?? homedir();

/** Opens a file a reply names, relative to the project, at a line. */
export async function openProjectFile(cwd: string, path: string, line?: number): Promise<void> {
  let full = path.startsWith("~/") ? join(homedir(), path.slice(2)) : isAbsolute(path) ? path : join(cwd, path);
  // A card's link to an ADR the page has not read yet names it by id alone.
  if (!existsSync(full)) full = adrFile(full) ?? full;
  if (!existsSync(full)) {
    void vscode.window.showWarningMessage(`No such file: ${path}`);
    return;
  }
  // A folder is shown where it is, in the Explorer.
  if (statSync(full).isDirectory()) {
    await vscode.commands.executeCommand("revealInExplorer", vscode.Uri.file(full));
    return;
  }
  const at = line ? new vscode.Position(Math.max(0, line - 1), 0) : undefined;
  await vscode.window.showTextDocument(vscode.Uri.file(full), {
    viewColumn: vscode.ViewColumn.One,
    selection: at ? new vscode.Range(at, at) : undefined,
  });
}

let output: vscode.OutputChannel | undefined;
export function log(line: string): void {
  output ??= vscode.window.createOutputChannel("HITM");
  output.appendLine(`${new Date().toISOString()} ${line}`);
}

export function settings(): MarkupSettings {
  const c = vscode.workspace.getConfiguration("hitm");
  return { ticketUrl: c.get("ticketUrl", ""), ticketPrefixes: c.get<string[]>("ticketPrefixes", []), issues: issueContextOf(projectDir()) };
}

/** The settings, with the keys the window has records of, to find the tickets a text cites. */
const citing = (): MarkupSettings => ({ ...settings(), recorded: new Set(tickets.all().keys()) });

/**
 * Records the tickets an entry cites. A side discussion's entry carries its own
 * session and number. `fetch` is false for history read back, so opening an old
 * conversation does not fetch everything it ever cited.
 */
export function citeTickets(entry: Entry, sessionId: string, side?: number, fetch = true): void {
  if (entry.kind !== "user" && entry.kind !== "assistant") return;
  const s = citing();
  for (const { key, raw, bare } of ticketMentions(entry.text, s)) {
    const citation = {
      at: new Date().toISOString(),
      session: sessionId,
      entry: entry.id,
      ...(side ? { side } : {}),
      ...(entry.n ? { n: entry.n } : {}),
      quote: quoteAround(entry.text, raw),
    };
    // Written only as #12: an issue once the host says so.
    if (bare) tickets.citeBare(key, citation, fetch);
    else tickets.cite(key, citation, s, fetch);
  }
}

/** The conversation the sidebar and the outline show: the last active panel's, else the main one. */
export const listedPanel = (): Listed | undefined => lastActive() ?? ConversationPanel.current;

/** Keeps a tracker read Claude made: the input must name exactly one ticket. */
export function noteTicketRead(tool: string, input: Record<string, unknown>, text: string): void {
  const s = citing();
  const named = new Set<string>();
  for (const v of Object.values(input)) {
    if (typeof v === "string" && KEY.test(v.trim())) {
      for (const key of findTickets(v.trim(), s)) named.add(key);
    }
  }
  if (named.size === 1) void tickets.capture([...named][0], tool, text);
}

export class ConversationPanel implements SideOwner {
  static current: ConversationPanel | undefined;
  /** Fires when the open panel's decisions, terms, entries or side discussions change, or it opens or closes. */
  static readonly changed = new vscode.EventEmitter<void>();

  private readonly panel: vscode.WebviewPanel;
  readonly context: vscode.ExtensionContext;
  private readonly folder = workspaceDir();
  readonly cwd = this.folder ?? homedir();
  private readonly files = new FileResolver(this.cwd);
  /** History is kept per project folder in global state, so it survives windows without a folder. */
  readonly conversations: Conversations;
  private saved: Saved;
  private session!: ClaudeSession;
  /** The top bar's model; a new one with each session. */
  private modelPick!: ModelPick;
  private snapshotNow: Snapshot;
  private stopWatching?: () => void;
  private busy = false;
  /** Set once the user closes the panel; the session may still report as it shuts down. */
  private disposed = false;
  private activity: Activity[] = [];
  private usage?: ContextUsage;
  private readonly sidePanels = new Map<number, SidePanel>();
  /** Commands run in the panel since Claude last heard from the user; they go with the next message. */
  private notes: string[] = [];
  private readonly disposables: vscode.Disposable[] = [];
  /** Labelling turns for the outline; asked again while it runs, it goes round once more. */
  private labelling = false;
  private labelAgain = false;
  /** Opened or started anew by a command: the composer takes the focus once the page has its conversation. */
  private focusOnInit = false;

  static show(context: vscode.ExtensionContext): ConversationPanel {
    if (ConversationPanel.current) {
      ConversationPanel.current.panel.reveal();
      ConversationPanel.current.focusSoon();
      return ConversationPanel.current;
    }
    const panel = vscode.window.createWebviewPanel(VIEW_TYPE, "Conversation", vscode.ViewColumn.Beside, webviewOptions(context.extensionUri));
    const created = (ConversationPanel.current = new ConversationPanel(panel, context));
    created.focusOnInit = true;
    created.focusSoon();
    return created;
  }

  /**
   * Gives the panel the keyboard focus again a moment after a command opened or
   * reset it, and the composer with it. Run from the command palette (or a picker),
   * the command reveals the panel while the palette is still open; closing, the
   * palette hands the focus back to the file or the Output panel that had it, and
   * VS Code then drops the webview's focus, since something else holds it. Asked
   * again once the palette is gone, it sticks.
   */
  private focusSoon(): void {
    setTimeout(() => {
      if (this.disposed) return;
      this.panel.reveal(this.panel.viewColumn, false);
      this.post({ type: "focusComposer" });
    }, FOCUS_AFTER_COMMAND_MS);
  }

  /** Brings back a panel VS Code kept open across a restart. */
  static revive(panel: vscode.WebviewPanel, context: vscode.ExtensionContext): void {
    panel.webview.options = webviewOptions(context.extensionUri);
    ConversationPanel.current = new ConversationPanel(panel, context);
  }

  private constructor(panel: vscode.WebviewPanel, context: vscode.ExtensionContext) {
    this.panel = panel;
    this.context = context;
    this.conversations = new Conversations(context.globalState, this.cwd);
    this.saved = this.conversations.main() ?? { sessionId: randomUUID(), started: false, entries: [] };
    numberMessages(this.saved);
    this.snapshotNow = this.emptySnapshot();
    this.session = this.newSession();
    panel.webview.html = webviewHtml(panel.webview, context.extensionUri, "Conversation");
    panel.onDidDispose(() => this.dispose(), null, this.disposables);
    panel.onDidChangeViewState(
      (e) => {
        if (!e.webviewPanel.active) return;
        activated(this);
        this.post({ type: "focusComposer" });
      },
      null,
      this.disposables,
    );
    if (panel.active) activated(this);
    panel.webview.onDidReceiveMessage((m: FromWebview) => this.receive(m), null, this.disposables);
    vscode.workspace.onDidChangeConfiguration(
      (e) => {
        if (e.affectsConfiguration("hitm")) {
          this.sendInit();
          for (const p of this.sidePanels.values()) p.sendInit();
        }
      },
      null,
      this.disposables,
    );
    tickets.onDidChange(() => this.postTickets(), null, this.disposables);
    documents.onDidChange(() => this.postDocuments(), null, this.disposables);
    editorThemes.onDidChange(() => this.postTheme(), null, this.disposables);
    void this.watch();
    void this.labelTurns();
  }

  // --- what side panels and the sidebar read ----------------------------------------

  get snapshot(): Snapshot {
    return this.snapshotNow;
  }

  get mainSessionId(): string {
    return this.session.id;
  }

  readonly takesMessages = true;

  /** True while Claude works on a turn of the main conversation. */
  get isBusy(): boolean {
    return this.busy;
  }

  get contextUsage(): ContextUsage | undefined {
    return this.usage;
  }

  get history(): Entry[] {
    return this.saved.entries;
  }

  /** The main conversation's messages, for the cards of [[M7]] in side panels. */
  get messages(): MessageGist[] {
    return messageGists(this.saved.entries);
  }

  /** What side panels were last sent as the main conversation's messages. */
  private postedMessages = "";

  /** Sends side panels the main conversation's messages when they changed: a new message, or its answer starting. */
  private postMessagesToSides(): void {
    if (!this.sidePanels.size) return;
    const now = JSON.stringify(this.messages);
    if (now === this.postedMessages) return;
    this.postedMessages = now;
    for (const p of this.sidePanels.values()) p.postMainMessages();
  }

  /** Shows the panel scrolled to message N, from [[M7]] clicked in a side panel. */
  showMessage(n: number): void {
    const entry = this.saved.entries.find((e) => e.kind === "user" && e.n === n);
    if (entry) this.revealEntry(entry.id);
    else this.reveal();
  }

  get listTitle(): string {
    return "Main conversation";
  }

  /** The main session and its side discussions' sessions: whose citations make the ticket list. */
  get sessions(): Set<string> {
    return new Set([this.session.id, ...(this.saved.sides ?? []).map((s) => s.sessionId)]);
  }

  /** Runs a slash command as if the user typed it, such as `/dec 3 …` from the sidebar. */
  async run(text: string): Promise<void> {
    await this.command(text.trim());
  }

  /** Shows the panel scrolled to an entry, or a side discussion's passage in it, flashing it; NOTE, a band saying why, above it. */
  revealEntry(entryId: string, side?: number, note?: string): void {
    this.panel.reveal(undefined, false);
    this.post({ type: "reveal", entryId, ...(side ? { side } : {}), ...(note ? { note } : {}) });
  }

  /** Brings the panel forward. */
  reveal(): void {
    this.panel.reveal();
  }

  noteToolResult(tool: string, input: Record<string, unknown>, text: string): void {
    noteTicketRead(tool, input, text);
  }

  showTicketGraph(key: string): void {
    showTicketGraph(this.context, key);
  }

  side(id: number): Side | undefined {
    return this.saved.sides?.find((s) => s.id === id);
  }

  /** Called by a side panel after it changed its side discussion. */
  sideChanged(): void {
    void this.save();
    this.postSides();
    ConversationPanel.changed.fire();
  }

  /** Puts side-discussion text on the next main message, replacing that side's earlier one. */
  attach(attachment: Attachment): void {
    const list = (this.saved.attachments ?? []).filter((a) => a.sideId !== attachment.sideId);
    this.saved.attachments = [...list, attachment];
    void this.save();
    this.post({ type: "attachments", attachments: this.saved.attachments });
    this.panel.reveal(undefined, true);
  }

  forgetSidePanel(id: number): void {
    this.sidePanels.delete(id);
  }

  openFile(path: string, line?: number): Promise<void> {
    return openProjectFile(this.cwd, path, line);
  }

  resolveFiles(names: string[]): Promise<Record<string, string | null>> {
    return this.files.resolveAll(names.slice(0, 200));
  }

  /** Files and folders for `@…` in a composer, this panel's or a side discussion's. */
  completeFiles(query: string): Promise<Completion[]> {
    return this.files.complete(query);
  }

  /** Opens a side panel for a saved side discussion, or brings its panel forward. */
  openSide(id: number, panel?: vscode.WebviewPanel): void {
    const side = this.side(id);
    if (!side) {
      panel?.dispose();
      return;
    }
    const open = this.sidePanels.get(id);
    if (open) {
      open.reveal();
      panel?.dispose();
      return;
    }
    this.sidePanels.set(id, new SidePanel(this, side, panel));
  }

  /** ADR 20261218-170606: opens side discussion ID at its message N, from a click on [[S1.M3]]. */
  openSideAt(id: number, n: number): void {
    this.openSide(id);
    this.sidePanels.get(id)?.showMessage(n);
  }

  // --- the main conversation ----------------------------------------------------------

  /** Starts a fresh conversation with a new session and an empty ledger. */
  async reset(): Promise<void> {
    await this.replace({ sessionId: randomUUID(), started: false, entries: [] });
  }

  /**
   * Makes another conversation the main one, such as a session continued from the
   * picker. The one it replaces is put away for the picker.
   */
  adopt(saved: Saved): Promise<void> {
    return this.replace(saved);
  }

  private async replace(saved: Saved): Promise<void> {
    this.session.close();
    for (const p of [...this.sidePanels.values()]) p.close();
    await this.conversations.archive(this.saved);
    this.saved = saved;
    numberMessages(this.saved);
    this.notes = [];
    await this.save();
    this.session = this.newSession();
    this.busy = false;
    this.activity = [];
    this.usage = undefined;
    this.post({ type: "clear" });
    this.focusOnInit = true;
    this.sendInit();
    await this.watch();
    ConversationPanel.changed.fire();
    this.panel.reveal();
    this.focusSoon();
    void this.labelTurns();
  }

  private newSession(): ClaudeSession {
    const c = vscode.workspace.getConfiguration("hitm");
    this.modelPick = new ModelPick({
      cwd: this.cwd,
      session: () => this.session,
      picked: () => this.saved.model,
      setPicked: (value) => {
        this.saved.model = value;
        void this.save();
      },
      post: (message) => this.post(message),
    });
    return new ClaudeSession(
      {
        cwd: this.cwd,
        sessionId: this.saved.sessionId,
        started: this.saved.started,
        model: startModel(this.saved.model, modelSetting()),
        permissionMode: (c.get("permissionMode") || undefined) as never,
        canUseTool: this.canUseTool,
        documentPrefixes: () => documents.prefixes(),
        hasDecisions: () => documents.hasDecisions(),
      },
      {
        entry: (entry) => this.addEntry(entry),
        // ADR 20261222-161109: a command Claude Code shows only in its terminal opens in one.
        terminalOnly: (command) => void this.openInTerminal(command),
        busy: (busy) => {
          this.busy = busy;
          this.post({ type: "busy", busy });
          if (!busy) {
            void this.refreshUsage();
            void this.labelTurns();
          }
        },
        activity: (activity) => {
          this.activity = activity;
          this.post({ type: "activity", activity });
        },
        session: (id) => {
          const changed = id !== this.saved.sessionId;
          this.saved.sessionId = id;
          this.saved.started = true;
          void this.save();
          if (changed) void this.watch();
        },
        suggestion: (text) => this.post({ type: "suggestion", text }),
        model: (id) => this.modelPick.reported(id),
        toolResult: (call) => this.noteToolResult(call.tool, call.input, call.text),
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
      this.snapshotNow = { ...s, noFolder: !this.folder };
      this.post({ type: "snapshot", snapshot: this.snapshotNow });
      for (const p of this.sidePanels.values()) p.postSnapshot(this.snapshotNow);
      const line = `read ${s.terms.length} terms from ${where.terms}; ${s.decisions.length} decisions from ${where.decisions}`;
      if (line !== last) log((last = line));
      ConversationPanel.changed.fire();
    };
    // Ticket records sit beside the ledgers: <project>/.claude/tickets/.
    tickets.open(join(dirname(dirname(where.decisions)), "tickets"), this.cwd);
    documents.open(this.cwd);
    termIndex.open(this.cwd, where.terms);
    this.citeHistory();
    log(`project ${this.cwd}${this.folder ? "" : " (no folder open, using the home folder)"}; session ${id}`);
    apply(await readSnapshot(id, this.cwd, where));
    this.stopWatching = watchSnapshot(id, this.cwd, where, apply);
  }

  /** Citations for history from before ticket records, or written in another window. Fetches nothing. */
  private citeHistory(): void {
    for (const e of this.saved.entries) citeTickets(e, this.saved.sessionId, undefined, false);
    for (const side of this.saved.sides ?? []) for (const e of side.entries) citeTickets(e, side.sessionId, side.id, false);
  }

  private postDocuments(): void {
    const message: ToWebview = { type: "documents", items: documents.items };
    this.post(message);
    for (const p of this.sidePanels.values()) p.postMessage(message);
  }

  private postTickets(): void {
    const message: ToWebview = { type: "tickets", tickets: tickets.cards(), fetchCost: tickets.fetchCost() };
    this.post(message);
    for (const p of this.sidePanels.values()) p.postMessage(message);
  }

  private emptySnapshot(): Snapshot {
    return { sessionId: this.saved.sessionId, project: this.cwd, noFolder: !this.folder, terms: [], decisions: [] };
  }

  private addEntry(entry: Entry): Entry {
    // A reply growing a paragraph at a time comes again under its id.
    if (!replaceEntry(this.saved.entries, entry)) {
      numberEntry(this.saved, entry);
      this.saved.entries.push(entry);
      if (this.saved.entries.length > MAX_ENTRIES) this.saved.entries.splice(0, this.saved.entries.length - MAX_ENTRIES);
    }
    void this.save();
    this.post({ type: "entry", entry });
    this.postMessagesToSides();
    citeTickets(entry, this.saved.sessionId);
    ConversationPanel.changed.fire();
    return entry;
  }

  /**
   * Labels finished turns with their kind of work, for the outline: the summary
   * model reads each turn's message, tools and the start of its reply.
   */
  private async labelTurns(): Promise<void> {
    if (this.labelling) {
      this.labelAgain = true;
      return;
    }
    this.labelling = true;
    const model = vscode.workspace.getConfiguration("hitm").get<string>("summaryModel") || undefined;
    try {
      do {
        this.labelAgain = false;
        const all = turns(this.saved.entries);
        const todo = all.filter((t) => !t.message.phase && t.message.n);
        // The turn Claude is still working on is not finished.
        if (this.busy && todo[todo.length - 1] === all[all.length - 1]) todo.pop();
        while (todo.length && !this.disposed) {
          const batch = todo.splice(0, LABEL_BATCH);
          const before = all.slice(0, all.indexOf(batch[0])).reverse().find((t) => t.message.phase)?.message.phase;
          const labels = parseLabels(await ask(labelPrompt(batch, before), this.cwd, model), batch.map((t) => t.message.n!));
          for (const t of batch) t.message.phase = labels.get(t.message.n!) ?? t.message.phase;
          if (labels.size < batch.length) log(`labelled ${labels.size} of ${batch.length} turns for the outline`);
          await this.save();
          ConversationPanel.changed.fire();
        }
      } while (this.labelAgain && !this.disposed);
    } catch (err) {
      log(`could not label turns for the outline: ${(err as Error).message}`);
    } finally {
      this.labelling = false;
    }
  }

  private save(): Thenable<void> {
    return this.conversations.saveMain(this.saved);
  }

  private post(message: ToWebview): void {
    if (this.disposed) return;
    void this.panel.webview.postMessage(message);
  }

  /** The session's side discussions, without their entries: what a side panel and the lists are sent. */
  get sides(): SideInfo[] {
    return (this.saved.sides ?? []).map((s) => sideInfo(s, false));
  }

  private postSides(): void {
    this.post({ type: "sides", sides: (this.saved.sides ?? []).map((s) => sideInfo(s)), view: { kind: "main" } });
    // Side panels too, so their [[S2]] is checked against the session's side discussions.
    for (const p of this.sidePanels.values()) p.postSides(this.sides);
  }

  private sendInit(): void {
    this.post({
      type: "init",
      view: { kind: "main" },
      entries: this.saved.entries,
      snapshot: this.snapshotNow,
      settings: settings(),
      busy: this.busy,
      activity: this.activity,
      sides: (this.saved.sides ?? []).map((s) => sideInfo(s)),
      attachments: this.saved.attachments ?? [],
      costs: this.costs(),
      documents: documents.items,
    });
    if (this.focusOnInit) {
      this.focusOnInit = false;
      this.post({ type: "focusComposer" });
    }
    this.postTickets();
    this.postTheme();
    void commandsFor(this.cwd).then((commands) => this.post({ type: "commands", commands }));
    void this.modelPick.post();
  }

  private async postTheme(): Promise<void> {
    this.post({ type: "theme", ...(await editorThemes.forPage()) });
  }

  // --- side discussions ---------------------------------------------------------------

  private sideMode(): SideMode {
    return vscode.workspace.getConfiguration("hitm").get<SideMode>("sideDiscussion.context", "fork");
  }

  private async refreshUsage(): Promise<void> {
    this.usage = (await this.session.contextUsage()) ?? this.usage;
    this.post({ type: "costs", costs: this.costs() });
    for (const p of this.sidePanels.values()) p.postCosts();
  }

  /** The Discuss hint: what starting a side discussion reads. */
  private costs(): Costs {
    if (this.sideMode() === "fork" && this.session.hasTranscript) {
      const total = this.usage?.total ?? tokens(this.saved.entries.map((e) => e.text).join("\n"));
      return { discuss: `reads ${formatTokens(total)}${this.usage ? "" : "+"} tokens, mostly cached` };
    }
    return { discuss: `sends ${formatTokens(tokens(digest(this.saved.entries, "")))} tokens of digest` };
  }

  private async discuss(entryId: string, quote: string): Promise<void> {
    const sides = (this.saved.sides ??= []);
    const id = sides.reduce((max, s) => Math.max(max, s.id), 0) + 1;
    let mode = this.sideMode();
    let sessionId: string = randomUUID();
    let started = false;
    if (mode === "fork") {
      if (!this.session.hasTranscript) mode = "handoff";
      else {
        try {
          sessionId = await forkSession(this.session.id, this.cwd, this.session.forkPoint);
          started = true;
        } catch (err) {
          log(`fork failed, using a handoff: ${(err as Error).message}`);
          mode = "handoff";
        }
      }
    }
    // The side discussion records decisions with `dec -s <main>`, which needs the file.
    try {
      ensureLedger((await locate(this.cwd, this.session.id)).decisions, this.session.id);
    } catch (err) {
      log(`could not create the main ledger: ${(err as Error).message}`);
    }
    const side: Side = { id, anchorId: entryId, quote: quote.slice(0, 2000), mode, status: "open", sessionId, started, entries: [] };
    sides.push(side);
    log(`side discussion S${id}: ${mode}${started ? ` from session ${this.session.id}` : ""}, session ${sessionId}`);
    this.sideChanged();
    this.openSide(id);
  }

  /** The digest a handoff side discussion starts from. */
  handoffContext(anchorId: string): string {
    return digest(this.saved.entries, anchorId);
  }

  /**
   * A slash command. `/dec` and `/terms` run here, and Claude hears about them with
   * the next message. `/clear` starts a new conversation and `/resume` opens the
   * session picker. Other commands go to Claude as typed, without a message number,
   * which would stop Claude Code from reading them as commands; one Claude Code
   * shows only in its terminal UI opens in a terminal.
   */
  private async command(text: string): Promise<void> {
    // ADR 20261222-161102: `/clear` starts a new conversation here; Claude Code would clear only its own context.
    if (isNewConversation(text)) return this.reset();
    // ADR 20261222-161110: `/resume` opens the session picker.
    if (isResume(text)) {
      await vscode.commands.executeCommand("hitm.openSession");
      return;
    }
    const c = parseCommand(text);
    if (!c) {
      this.addEntry({ id: randomUUID(), kind: "command", text });
      return this.sendToClaude(text);
    }
    const done = await handleCommand(c, this.cwd, this.session.id);
    this.addEntry({ id: randomUUID(), kind: "command", text, output: done.output });
    if (done.note) this.notes.push(done.note);
    if (done.prompt) await this.sendToClaude([...this.notes.splice(0), done.prompt].join("\n\n"));
  }

  /** Opens COMMAND, which Claude Code shows only in its terminal UI, in a terminal, and says so under the line typed. */
  private async openInTerminal(command: string): Promise<void> {
    const typed = typedCommand(command, this.saved.entries);
    const said = await openInTerminal(typed, this.cwd);
    const entry = this.saved.entries.findLast((e) => e.kind === "command" && e.text === typed);
    this.addEntry(entry ? { ...entry, output: said } : { id: randomUUID(), kind: "status", text: said });
  }

  /** Sends text to Claude; a user message's transcript entry takes the id of its entry here. */
  private async sendToClaude(text: string, uuid?: string): Promise<void> {
    try {
      await this.session.send(text, uuid);
    } catch (err) {
      this.addEntry({ id: randomUUID(), kind: "error", text: `Could not start Claude: ${(err as Error).message}` });
      this.post({ type: "busy", busy: false });
    }
  }

  // --- messages from the page ---------------------------------------------------------

  private async receive(m: FromWebview): Promise<void> {
    switch (m.type) {
      case "ready":
        this.sendInit();
        return;
      case "send": {
        if (!m.text.trim()) return;
        if (m.text.trim().startsWith("/")) return this.command(m.text.trim());
        const attached = this.saved.attachments?.length ? this.saved.attachments : undefined;
        const { id, n } = this.addEntry({ id: randomUUID(), kind: "user", text: m.text, ...(attached ? { attached } : {}) });
        // Claude sees the number, so it can cite this message as [[M<n>]].
        let text = `[M${n}] ${m.text}`;
        if (attached) {
          text += "\n\n" + attached.map((a) => attachmentText(a, this.side(a.sideId))).join("\n\n");
          this.saved.attachments = [];
          void this.save();
          this.post({ type: "attachments", attachments: [] });
        }
        if (this.notes.length) text += "\n\n" + this.notes.splice(0).join("\n\n");
        await this.sendToClaude(text, id);
        return;
      }
      case "interrupt":
        await this.session.interrupt();
        return;
      case "pickModel":
        await this.modelPick.pick();
        return;
      case "stopTask":
        await this.session.stopTask(m.id);
        return;
      case "copy":
        await vscode.env.clipboard.writeText(m.text);
        return;
      case "openUrl":
        if (/^https?:\/\//.test(m.url)) await vscode.env.openExternal(vscode.Uri.parse(m.url));
        return;
      case "goToOrigin":
        await vscode.commands.executeCommand(HOVER_COMMANDS.origin, m.origin);
        return;
      case "openFile":
        await this.openFile(m.path, m.line);
        return;
      case "showTerm":
        await showTerm(this.cwd, m.id, m.references);
        return;
      case "showRef":
        await showRef(this.cwd, m.kind, m.key, m.references);
        return;
      case "renameTerm":
        await askRenameTerm(this.cwd, m.id);
        return;
      case "codeNames":
        this.post({ type: "codeNames", id: m.id, names: await codeNamesOfTerm(this.cwd, m.id) });
        return;
      case "cardLook":
        setCardLook(m.look);
        return;
      case "resolveFiles":
        this.post({ type: "files", found: await this.resolveFiles(m.names) });
        return;
      case "completeFiles":
        this.post({ type: "fileCompletions", id: m.id, items: await this.completeFiles(m.query) });
        return;
      case "listCommands":
        this.post({ type: "commands", commands: await commandsFor(this.cwd) });
        return;
      case "discuss":
        await this.discuss(m.entryId, m.quote);
        return;
      case "proposeTerm": {
        const said = await askProposeTerm(this.cwd, this.session.id, m.quote, this.snapshot.terms);
        if (said) this.notes.push(proposedNote(said));
        return;
      }
      case "openSide":
        this.openSide(m.id);
        return;
      case "openMessage": {
        const at = parseMessageKey(m.key);
        if (at?.side) this.openSideAt(at.side, at.n);
        else if (at) this.showMessage(at.n);
        return;
      }
      case "fetchTicket":
        await tickets.fetch(m.key);
        return;
      case "listChildren":
        await tickets.listChildren(m.key);
        return;
      case "ticketGraph":
        this.showTicketGraph(m.key);
        return;
      case "editAttachment": {
        const a = this.saved.attachments?.find((x) => x.sideId === m.sideId && x.kind === "summary");
        if (a) {
          a.text = m.text;
          void this.save();
        }
        return;
      }
      case "toolCall":
        this.post({ type: "toolCall", id: m.id, detail: await toolCall(m.id, this.cwd, this.sessions, [this.session]) });
        return;
      case "dropAttachment":
        this.saved.attachments = (this.saved.attachments ?? []).filter((a) => !(a.sideId === m.sideId && a.kind === "summary"));
        void this.save();
        this.post({ type: "attachments", attachments: this.saved.attachments });
        return;
    }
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

  private dispose(): void {
    this.disposed = true;
    ConversationPanel.current = undefined;
    closed(this);
    ConversationPanel.changed.fire();
    this.session.close();
    for (const p of [...this.sidePanels.values()]) p.close();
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
export async function askQuestions(input: Record<string, unknown>): Promise<PermissionResult> {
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
