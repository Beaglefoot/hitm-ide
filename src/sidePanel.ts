// A side discussion's panel: a read-only Claude session about one passage of the
// main discussion. Its state lives in the main panel's saved conversation.

import * as vscode from "vscode";
import { HOVER_COMMANDS } from "./core/hoverCard.ts";
import { randomUUID } from "node:crypto";
import type { CanUseTool } from "@anthropic-ai/claude-agent-sdk";
import { handleCommand, isNewConversation, isPromote, isResume, parseCommand, typedCommand } from "./core/commands.ts";
import { openInTerminal } from "./terminalCommand.ts";
import { expandTypedSkill } from "./core/skills.ts";
import { toolSummary } from "./core/activity.ts";
import { toolCall } from "./toolCalls.ts";
import { ask, ClaudeSession, type ContextUsage } from "./core/session.ts";
import { firstMessage, formatTokens, pointDecAt, SUMMARY_PROMPT, sideInfo, sidePrompt, tokens, transcript, type Side } from "./core/side.ts";
import type { Activity, Attachment, Costs, Entry, FromWebview, MessageGist, SideInfo, Snapshot, ToWebview, View } from "./core/types.ts";
import type { Completion } from "./core/complete.ts";
import { messageKey, numberEntry, parseMessageKey, replaceEntry } from "./core/history.ts";
import { askQuestions, citeTickets, log, settings } from "./panel.ts";
import { documents } from "./documents.ts";
import { activated, type Listed } from "./listed.ts";
import { tickets } from "./tickets.ts";
import { commandsFor } from "./completion.ts";
import { startModel } from "./core/models.ts";
import { ModelPick, modelSetting } from "./modelPick.ts";
import { askRenameTerm, codeNamesOfTerm, setCardLook, showRef, showTerm } from "./termsClient.ts";
import { askProposeTerm, proposedNote } from "./proposeTerm.ts";
import { editorThemes } from "./theme.ts";
import { webviewHtml, webviewOptions } from "./webviewHtml.ts";

export const SIDE_VIEW_TYPE = "hitm.side";
const MAX_ENTRIES = 300;

/** Tools a side discussion never gets: everything that edits, and subagents that could. */
const NO_EDITS = ["Edit", "Write", "NotebookEdit", "MultiEdit", "Agent", "Task"];
/** Tools that only read, allowed without asking. */
const READ_ONLY = new Set(["Read", "Grep", "Glob", "LS", "WebFetch", "WebSearch", "TodoWrite", "Skill", "ToolSearch"]);
/** `dec` and `terms` keep the ledger and term list; nothing else may run unasked. */
const BOOKKEEPING = /^\s*(dec|terms)\s[^;&|`$<>]*$/;

const title = (side: Side) => `S${side.id}: ${side.quote.replace(/\s+/g, " ").slice(0, 30)}${side.quote.length > 30 ? "…" : ""}`;

/**
 * The conversation a side discussion is about, which keeps its state: the main
 * conversation, or a session open read-only (P42), which forks itself. "main"
 * below is that conversation, whichever it is.
 */
export interface SideOwner extends Listed {
  readonly context: vscode.ExtensionContext;
  readonly cwd: string;
  /** The session whose ledger the side discussion records decisions in. */
  readonly mainSessionId: string;
  /** False in a session open read-only: Bring back and Merge need a conversation that takes messages. */
  readonly takesMessages: boolean;
  readonly snapshot: Snapshot;
  readonly sides: SideInfo[];
  readonly messages: MessageGist[];
  readonly contextUsage: ContextUsage | undefined;
  sideChanged(): void;
  noteToolResult(tool: string, input: Record<string, unknown>, text: string): void;
  handoffContext(anchorId: string): string;
  openFile(path: string, line?: number): Promise<void>;
  resolveFiles(names: string[]): Promise<Record<string, string | null>>;
  completeFiles(query: string): Promise<Completion[]>;
  openSide(id: number, panel?: vscode.WebviewPanel): void;
  openSideAt(id: number, n: number): void;
  showMessage(n: number): void;
  showTicketGraph(key: string): void;
  reveal(): void;
  run(text: string): Promise<void>;
  attach(attachment: Attachment): void;
  forgetSidePanel(id: number): void;
}

export class SidePanel {
  private readonly main: SideOwner;
  private readonly side: Side;
  private readonly panel: vscode.WebviewPanel;
  private readonly session: ClaudeSession;
  /** The top bar's model: this side discussion's own. */
  private readonly modelPick: ModelPick;
  private busy = false;
  /** Set once the user closes the panel; the session may still report as it shuts down. */
  private disposed = false;
  private activity: Activity[] = [];
  /** Commands run in the panel since Claude last heard from the user. */
  private notes: string[] = [];
  private readonly disposables: vscode.Disposable[] = [];
  /** A side discussion just opened, not one brought back after a restart: the composer takes the focus once the page has it. */
  private focusOnInit: boolean;
  /** True once the page has asked for its entries: messages posted before then are lost. */
  private ready = false;
  /** The entry to show once the page is ready, for [[S1.M3]] clicked before this panel was open. */
  private revealOnInit: string | undefined;

  constructor(main: SideOwner, side: Side, revived?: vscode.WebviewPanel) {
    this.main = main;
    this.focusOnInit = !revived;
    this.side = side;
    const uri = main.context.extensionUri;
    this.panel = revived ?? vscode.window.createWebviewPanel(SIDE_VIEW_TYPE, title(side), vscode.ViewColumn.Beside, webviewOptions(uri));
    if (revived) this.panel.webview.options = webviewOptions(uri);
    this.panel.title = title(side);
    this.panel.webview.html = webviewHtml(this.panel.webview, uri, title(side));
    this.panel.onDidDispose(() => this.dispose(), null, this.disposables);
    // A side discussion belongs to the main conversation: the sidebar lists that.
    this.panel.onDidChangeViewState(
      (e) => {
        if (!e.webviewPanel.active) return;
        activated(main);
        this.post({ type: "focusComposer" });
      },
      null,
      this.disposables,
    );
    this.panel.webview.onDidReceiveMessage((m: FromWebview) => this.receive(m), null, this.disposables);
    editorThemes.onDidChange(() => this.postTheme(), null, this.disposables);
    this.modelPick = new ModelPick({
      cwd: main.cwd,
      session: () => this.session,
      picked: () => side.model,
      setPicked: (value) => {
        side.model = value;
        main.sideChanged();
      },
      post: (message) => this.post(message),
    });
    this.session = new ClaudeSession(
      {
        cwd: main.cwd,
        sessionId: side.sessionId,
        started: side.started,
        model: startModel(side.model, modelSetting()),
        // Always ask, whatever the settings say: bypass mode would let edits through.
        permissionMode: "default",
        canUseTool: this.canUseTool,
        appendPrompt: sidePrompt(side, main.mainSessionId),
        documentPrefixes: () => documents.prefixes(),
        hasDecisions: () => documents.hasDecisions(),
        disallowedTools: NO_EDITS,
        hooks: {
          // Runs before permission checks, so it also covers commands your settings pre-approve.
          PreToolUse: [
            {
              matcher: "Bash",
              hooks: [
                async (hook) => {
                  const toolInput = "tool_input" in hook ? (hook.tool_input as Record<string, unknown>) : undefined;
                  const command = typeof toolInput?.command === "string" ? toolInput.command : undefined;
                  const rewritten = command && pointDecAt(command, main.mainSessionId);
                  if (!toolInput || !rewritten || rewritten === command) return {};
                  return { hookSpecificOutput: { hookEventName: "PreToolUse", updatedInput: { ...toolInput, command: rewritten } } };
                },
              ],
            },
          ],
        },
      },
      {
        entry: (entry) => this.addEntry(entry),
        // ADR 20261222-161109: a command Claude Code shows only in its terminal opens in one.
        terminalOnly: (command) => void this.openInTerminal(command),
        busy: (busy) => {
          this.busy = busy;
          this.post({ type: "busy", busy });
        },
        activity: (activity) => {
          this.activity = activity;
          this.post({ type: "activity", activity });
        },
        session: (id) => {
          side.sessionId = id;
          side.started = true;
          main.sideChanged();
        },
        suggestion: (text) => this.post({ type: "suggestion", text }),
        model: (id) => this.modelPick.reported(id),
        toolResult: (call) => main.noteToolResult(call.tool, call.input, call.text),
      },
    );
  }

  reveal(): void {
    this.panel.reveal();
  }

  /** ADR 20261218-170606: brings the panel forward scrolled to message N, S1.MN. */
  showMessage(n: number): void {
    this.panel.reveal();
    const entry = this.side.entries.find((e) => e.kind === "user" && e.n === n);
    if (!entry) return;
    if (this.ready) this.post({ type: "reveal", entryId: entry.id });
    else this.revealOnInit = entry.id;
  }

  close(): void {
    this.panel.dispose();
  }

  postSnapshot(snapshot: Snapshot): void {
    this.post({ type: "snapshot", snapshot });
  }

  postSides(sides: SideInfo[]): void {
    this.post({ type: "sides", sides, view: this.view() });
  }

  postMessage(message: ToWebview): void {
    this.post(message);
  }

  postCosts(): void {
    this.post({ type: "costs", costs: this.costs() });
  }

  private view(): View {
    return { kind: "side", side: sideInfo(this.side, false), ...(this.main.takesMessages ? {} : { of: this.main.mainSessionId }) };
  }

  sendInit(): void {
    this.post({
      type: "init",
      view: this.view(),
      entries: this.side.entries,
      snapshot: this.main.snapshot,
      settings: settings(),
      busy: this.busy,
      activity: this.activity,
      sides: this.main.sides,
      attachments: [],
      costs: this.costs(),
      documents: documents.items,
    });
    this.ready = true;
    this.postMainMessages();
    if (this.revealOnInit) {
      this.post({ type: "reveal", entryId: this.revealOnInit });
      this.revealOnInit = undefined;
    } else if (this.focusOnInit) {
      this.focusOnInit = false;
      this.post({ type: "focusComposer" });
    }
    this.post({ type: "tickets", tickets: tickets.cards(), fetchCost: tickets.fetchCost() });
    void this.postTheme();
    void commandsFor(this.main.cwd).then((commands) => this.post({ type: "commands", commands }));
    void this.modelPick.post();
  }

  /** The main conversation's messages, so [[M7]] here has a card and is not red. */
  postMainMessages(): void {
    this.post({ type: "mainMessages", messages: this.main.messages });
  }

  private async postTheme(): Promise<void> {
    this.post({ type: "theme", ...(await editorThemes.forPage()) });
  }

  /** Bring back: writing the summary reads the side discussion once. Merge: its length joins the main context. */
  private costs(): Costs {
    const text = transcript(this.side.entries, this.side.id);
    if (!text) return {};
    const n = tokens(text);
    const usage = this.main.contextUsage;
    const share = usage?.max ? `, +${Math.max(1, Math.round((n / usage.max) * 100))}% of context` : "";
    return {
      bringBack: `${formatTokens(n + tokens(SUMMARY_PROMPT))} tokens to summarize`,
      merge: `${formatTokens(n)} tokens${share}`,
    };
  }

  private post(message: ToWebview): void {
    if (this.disposed) return;
    void this.panel.webview.postMessage(message);
  }

  private addEntry(entry: Entry): Entry {
    if (!replaceEntry(this.side.entries, entry)) {
      numberEntry(this.side, entry);
      this.side.entries.push(entry);
      if (this.side.entries.length > MAX_ENTRIES) this.side.entries.splice(0, this.side.entries.length - MAX_ENTRIES);
    }
    this.main.sideChanged();
    this.post({ type: "entry", entry });
    this.postCosts();
    citeTickets(entry, this.side.sessionId, this.side.id);
    return entry;
  }

  private async receive(m: FromWebview): Promise<void> {
    switch (m.type) {
      case "ready":
        this.sendInit();
        return;
      case "send": {
        if (!m.text.trim() || this.side.status === "merged") return;
        if (m.text.trim().startsWith("/")) return this.command(m.text.trim());
        const first = !this.side.entries.some((e) => e.kind === "user");
        const { n } = this.addEntry({ id: randomUUID(), kind: "user", text: m.text });
        const context = this.side.mode === "handoff" ? this.main.handoffContext(this.side.anchorId) : undefined;
        // ADR 20261218-170605: Claude sees the number, [S1.M2]; the first message is
        // S1.M1 by the side prompt, after the passage that opens it.
        let text = first ? firstMessage(this.side, m.text, context) : `[${messageKey(n!, this.side.id)}] ${m.text}`;
        if (this.notes.length) text += "\n\n" + this.notes.splice(0).join("\n\n");
        await this.sendToClaude(text);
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
        await this.main.openFile(m.path, m.line);
        return;
      case "showTerm":
        await showTerm(this.main.cwd, m.id, m.references);
        return;
      case "showRef":
        await showRef(this.main.cwd, m.kind, m.key, m.references);
        return;
      case "renameTerm":
        await askRenameTerm(this.main.cwd, m.id);
        return;
      case "proposeTerm": {
        const said = await askProposeTerm(this.main.cwd, this.side.sessionId, m.quote, this.main.snapshot.terms);
        if (said) this.notes.push(proposedNote(said));
        return;
      }
      case "codeNames":
        this.post({ type: "codeNames", id: m.id, names: await codeNamesOfTerm(this.main.cwd, m.id) });
        return;
      case "cardLook":
        setCardLook(m.look);
        return;
      case "resolveFiles":
        this.post({ type: "files", found: await this.main.resolveFiles(m.names) });
        return;
      case "completeFiles":
        this.post({ type: "fileCompletions", id: m.id, items: await this.main.completeFiles(m.query) });
        return;
      case "listCommands":
        this.post({ type: "commands", commands: await commandsFor(this.main.cwd) });
        return;
      case "openSide":
        this.main.openSide(m.id);
        return;
      case "openMessage": {
        const at = parseMessageKey(m.key);
        if (!at) return;
        if (at.side === this.side.id) this.showMessage(at.n);
        else if (at.side) this.main.openSideAt(at.side, at.n);
        // ADR 20261218-170606: a bare M7 here is the main conversation's.
        else this.main.showMessage(at.n);
        return;
      }
      case "fetchTicket":
        await tickets.fetch(m.key);
        return;
      case "listChildren":
        await tickets.listChildren(m.key);
        return;
      case "ticketGraph":
        this.main.showTicketGraph(m.key);
        return;
      case "toolCall":
        this.post({ type: "toolCall", id: m.id, detail: await toolCall(m.id, this.main.cwd, [this.side.sessionId], [this.session]) });
        return;
      case "bringBack":
        await this.bringBack();
        return;
      case "merge":
        await this.merge();
        return;
    }
  }

  /**
   * A slash command. `/dec` and `/terms` run here against the main session's
   * ledger; their skills would use this side session's own. A skill with a shell
   * step goes to Claude with the step already run: permission mode "default"
   * cannot check it. `/clear` is refused: it belongs to the main conversation.
   * `/resume` opens the session picker. Other commands go to Claude as typed; one
   * Claude Code shows only in its terminal UI opens in a terminal.
   */
  private async command(text: string): Promise<void> {
    // ADR 20261222-161110: `/resume` opens the session picker.
    if (isResume(text)) {
      await vscode.commands.executeCommand("hitm.openSession");
      return;
    }
    if (isNewConversation(text)) {
      // ADR 20261222-161102: refused in a side discussion, whose messages and numbers clearing Claude's context would leave.
      this.addEntry({ id: randomUUID(), kind: "command", text, output: "A side discussion cannot be cleared. Type /clear in the main conversation to start a new one." });
      return;
    }
    const c = parseCommand(text);
    if (!c) {
      this.addEntry({ id: randomUUID(), kind: "command", text });
      const expanded = await expandTypedSkill(text, this.main.cwd, this.side.sessionId);
      return this.sendToClaude(expanded ? [...this.notes.splice(0), expanded].join("\n\n") : text);
    }
    if (isPromote(c)) {
      // Writing an ADR is an edit, which a side discussion never makes: the main conversation keeps it.
      this.main.reveal();
      return this.main.run(text);
    }
    const done = await handleCommand(c, this.main.cwd, this.main.mainSessionId);
    this.addEntry({ id: randomUUID(), kind: "command", text, output: done.output });
    if (done.note) this.notes.push(done.note);
    if (done.prompt) await this.sendToClaude([...this.notes.splice(0), done.prompt].join("\n\n"));
  }

  /** Opens COMMAND, which Claude Code shows only in its terminal UI, in a terminal, and says so under the line typed. */
  private async openInTerminal(command: string): Promise<void> {
    const typed = typedCommand(command, this.side.entries);
    const said = await openInTerminal(typed, this.main.cwd);
    const entry = this.side.entries.findLast((e) => e.kind === "command" && e.text === typed);
    this.addEntry(entry ? { ...entry, output: said } : { id: randomUUID(), kind: "status", text: said });
  }

  private async sendToClaude(text: string): Promise<void> {
    try {
      await this.session.send(text);
    } catch (err) {
      this.addEntry({ id: randomUUID(), kind: "error", text: `Could not start Claude: ${(err as Error).message}` });
      this.post({ type: "busy", busy: false });
    }
  }

  private async bringBack(): Promise<void> {
    if (!this.main.takesMessages) return;
    const text = transcript(this.side.entries, this.side.id);
    if (!text) return;
    this.post({ type: "working", label: "Writing the summary…" });
    try {
      const model = vscode.workspace.getConfiguration("hitm").get<string>("summaryModel") || undefined;
      const summary = await ask(SUMMARY_PROMPT + text, this.main.cwd, model);
      this.main.attach({ sideId: this.side.id, kind: "summary", text: summary });
    } catch (err) {
      log(`S${this.side.id} summary failed: ${(err as Error).message}`);
      void vscode.window.showErrorMessage(`Could not summarize S${this.side.id}: ${(err as Error).message}`);
    } finally {
      this.post({ type: "working", label: null });
    }
  }

  private async merge(): Promise<void> {
    if (!this.main.takesMessages) return;
    const text = transcript(this.side.entries, this.side.id);
    if (!text) return;
    const cost = this.costs().merge;
    const choice = await vscode.window.showWarningMessage(
      `Merge S${this.side.id} into the main discussion?`,
      { modal: true, detail: `Its whole text (${cost}) goes out with your next main message and stays in the main context. S${this.side.id} then closes.` },
      "Merge",
    );
    if (choice !== "Merge") return;
    this.side.status = "merged";
    this.session.close();
    this.main.attach({ sideId: this.side.id, kind: "merge", text });
    // Posts the side discussions to this panel too, with its view now merged.
    this.main.sideChanged();
  }

  private readonly canUseTool: CanUseTool = async (toolName, input) => {
    if (toolName === "AskUserQuestion") return askQuestions(input);
    if (NO_EDITS.includes(toolName)) return { behavior: "deny", message: "This side discussion is read-only." };
    if (READ_ONLY.has(toolName)) return { behavior: "allow", updatedInput: input };
    if (toolName === "Bash" && typeof input.command === "string" && BOOKKEEPING.test(input.command)) {
      return { behavior: "allow", updatedInput: input };
    }
    const choice = await vscode.window.showWarningMessage(
      `Side discussion S${this.side.id} is read-only. Allow ${toolName}?`,
      { modal: true, detail: `Allow it only if it changes nothing.\n\n${toolSummary(toolName, input)}` },
      "Allow",
    );
    return choice === "Allow"
      ? { behavior: "allow", updatedInput: input }
      : { behavior: "deny", message: "The user denied this: the side discussion is read-only." };
  };

  private dispose(): void {
    this.disposed = true;
    this.session.close();
    this.main.forgetSidePanel(this.side.id);
    for (const d of this.disposables) d.dispose();
  }
}
