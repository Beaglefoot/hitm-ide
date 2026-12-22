// Opening an existing session, CLI ones included: the picker, a read-only panel
// for a session that is not the main conversation, and Continue, which makes it
// the main one. Opening at a message is here for links, Go to origin and search.

import * as vscode from "vscode";
import { HOVER_COMMANDS } from "./core/hoverCard.ts";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { handleCommand, needsClaude, parseCommand } from "./core/commands.ts";
import { sessionTitle, ago, messageGists, mustFork, numberMessages, parseMessageKey, type Saved } from "./core/history.ts";
import { forkSession, loadSdk } from "./core/session.ts";
import { digest, formatTokens, sideInfo, tokens, type Side } from "./core/side.ts";
import { copyLedger, ensureLedger, locate, readSnapshot, watchSnapshot } from "./core/snapshot.ts";
import { forkPointAfter, settledAt, transcriptEntries, type TranscriptMessage } from "./core/transcript.ts";
import { parseSessionLink } from "./core/links.ts";
import { originNote } from "./core/origin.ts";
import { archivedOnly, archiveStore, liveTranscript, restoreTranscript, sessionInfo, sessionMessages, WHOLE_ID } from "./core/originArchive.ts";
import { FileResolver } from "./core/files.ts";
import type { Completion } from "./core/complete.ts";
import type { Attachment, Costs, Entry, FromWebview, MessageGist, Origin, SessionHead, SideInfo, Snapshot, ToWebview, View } from "./core/types.ts";
import { Conversations } from "./conversations.ts";
import { activated, closed, listedChanged } from "./listed.ts";
import { citeTickets, ConversationPanel, log, noteTicketRead, openProjectFile, projectDir, settings } from "./panel.ts";
import { SidePanel, type SideOwner } from "./sidePanel.ts";
import { showTicketGraph } from "./ticketGraph.ts";
import { documents } from "./documents.ts";
import { termIndex } from "./termIndex.ts";
import { readTranscript, toolCall } from "./toolCalls.ts";
import { askRenameTerm, originAtCursor, setCardLook, showRef, showTerm, transcriptMessage } from "./termsClient.ts";
import { askProposeTerm } from "./proposeTerm.ts";
import { TRANSCRIPT_SCHEME } from "./core/indexPlaces.ts";
import { editorThemes } from "./theme.ts";
import { tickets } from "./tickets.ts";
import { webviewHtml, webviewOptions } from "./webviewHtml.ts";

export const SESSION_VIEW_TYPE = "hitm.session";

/** A session as the read-only panel shows it, and where "at a message" lands in it. */
interface Loaded {
  saved: Saved;
  head: SessionHead;
  /** Transcript message uuid to entry id, when read from the transcript. */
  anchors?: Map<string, string>;
}

const short = (id: string) => id.slice(0, 8);

async function load(cwd: string, sessionId: string): Promise<Loaded | undefined> {
  const info = await sessionInfo(sessionId, cwd);
  const title = sessionTitle(info?.customTitle ?? info?.summary ?? short(sessionId));
  const kept = new Conversations(globalState(), cwd).archived(sessionId);
  if (kept) {
    // Side discussions kept from before they were numbered get their S1.M1 numbers.
    numberMessages(kept);
    return { saved: kept, head: { id: sessionId, title, source: "panel" } };
  }
  const messages = await readTranscript(sessionId, cwd);
  if (!messages.length) return undefined;
  const t = transcriptEntries(messages);
  const sides = new Conversations(globalState(), cwd).sidesOf(sessionId);
  return {
    saved: { sessionId, started: true, entries: t.entries, next: t.next, ...(sides ? { sides } : {}) },
    head: { id: sessionId, title, source: (await liveTranscript(sessionId, cwd)) ? "transcript" : "archive" },
    anchors: t.anchors,
  };
}

/** The entry to show for a message: itself, or for a transcript message, the entry that shows it. */
async function target(cwd: string, loaded: Loaded, messageId: string): Promise<string | undefined> {
  const { saved } = loaded;
  if (saved.entries.some((e) => e.id === messageId)) return messageId;
  if (loaded.anchors) return loaded.anchors.get(messageId);
  // History the panel kept: its ids are its own, so match the transcript's message by number.
  const t = transcriptEntries((await sessionMessages(saved.sessionId, cwd)) as unknown as TranscriptMessage[]);
  const shown = t.anchors.get(messageId);
  const at = t.entries.findIndex((e) => e.id === shown);
  const n = t.entries.slice(0, at + 1).reverse().find((e) => e.n !== undefined)?.n;
  return n === undefined ? undefined : saved.entries.find((e) => e.n === n)?.id;
}

let context: vscode.ExtensionContext;
const globalState = () => context.globalState;

export function registerSessions(ctx: vscode.ExtensionContext): void {
  context = ctx;
  ctx.subscriptions.push(
    vscode.commands.registerCommand("hitm.openSession", () => pickSession()),
    // ADR 20261216-144053: vscode://beaglefoot.hitm-ide/session/<id>?message=<uuid> opens the session at the message.
    vscode.window.registerUriHandler({
      handleUri(uri) {
        const link = parseSessionLink(uri.path, uri.query);
        if (link) return openSession(link.session, link.message);
        void vscode.window.showWarningMessage(`HITM cannot open ${uri.toString(true)}: a link names a session, as vscode://beaglefoot.hitm-ide/session/<id>?message=<uuid>.`);
      },
    }),
    vscode.commands.registerCommand(HOVER_COMMANDS.origin, (origin?: Origin) => goToOrigin(origin)),
    vscode.window.onDidChangeActiveTextEditor((editor) => void openedView(editor)),
    vscode.window.registerWebviewPanelSerializer(SESSION_VIEW_TYPE, {
      async deserializeWebviewPanel(panel, state: { sessionId?: string } | undefined) {
        if (state?.sessionId) await openSession(state.sessionId, undefined, panel);
        else panel.dispose();
      },
    }),
  );
}

/** Lists the project's sessions, newest first, and opens the one picked. */
export async function pickSession(): Promise<void> {
  const cwd = projectDir();
  const { listSessions } = await loadSdk();
  const conversations = new Conversations(globalState(), cwd);
  const sides = conversations.sideSessions();
  const main = ConversationPanel.current?.mainSessionId ?? conversations.main()?.sessionId;
  const now = Date.now();
  const live = await listSessions({ dir: cwd });
  const ids = new Set(live.map((s) => s.sessionId));
  // ADR 20261216-144052 (amended): sessions Claude Code cleaned up that the archive keeps, marked archived.
  const gone = (await archivedOnly(cwd)).filter((id) => !ids.has(id));
  const archived = gone.length ? await listSessions({ dir: cwd, sessionStore: archiveStore(cwd) }).catch(() => []) : [];
  const fromArchive = new Set(gone);
  const items = [...live, ...archived.filter((s) => fromArchive.has(s.sessionId))]
    .filter((s) => !sides.has(s.sessionId))
    .sort((a, b) => b.lastModified - a.lastModified)
    .map((s) => ({
      label: sessionTitle(s.customTitle ?? s.summary),
      description: [ago(s.lastModified, now), s.gitBranch].filter(Boolean).join(" · "),
      detail: `session ${short(s.sessionId)}${
        s.sessionId === main
          ? " · the main conversation"
          : conversations.archived(s.sessionId)
            ? " · kept by the panel"
            : fromArchive.has(s.sessionId)
              ? " · archived"
              : ""
      }`,
      sessionId: s.sessionId,
    }));
  if (!items.length) {
    void vscode.window.showInformationMessage("No Claude Code sessions in this project yet.");
    return;
  }
  const picked = await vscode.window.showQuickPick(items, {
    title: "Open a session",
    placeHolder: "Sessions in this project, from the panel and the CLI",
    matchOnDescription: true,
    matchOnDetail: true,
  });
  if (picked) await openSession(picked.sessionId);
}

/**
 * ADR 20261221-084952: a transcript's view is only what the peek shows. Opened in an
 * editor, from the peek or the references list, it closes again and the panel shows
 * the message the cursor was in, as Go to origin does.
 */
async function openedView(editor: vscode.TextEditor | undefined): Promise<void> {
  if (editor?.document.uri.scheme !== TRANSCRIPT_SCHEME) return;
  const uri = editor.document.uri;
  // The editor is given the place's selection once it is shown.
  await new Promise((resolve) => setTimeout(resolve, 50));
  const at = await transcriptMessage(uri, editor.selection.active.line);
  const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputText && t.input.uri.toString() === uri.toString());
  await vscode.window.tabGroups.close(tabs);
  if (at) await openSession(at.session, at.message);
}

/** The project's session whose id starts with PREFIX, Claude Code's or archived, when one does; a whole id as it is. */
async function sessionNamed(cwd: string, prefix: string): Promise<string | undefined> {
  if (WHOLE_ID.test(prefix)) return prefix;
  const { listSessions } = await loadSdk();
  const ids = new Set([...(await listSessions({ dir: cwd }).catch(() => [])).map((s) => s.sessionId), ...(await archivedOnly(cwd))]);
  const found = [...ids].filter((id) => id.startsWith(prefix));
  return found.length === 1 ? found[0] : undefined;
}

/** What Go to origin says when the transcript is gone: the gist stands in for it. */
function transcriptGone(o: Origin): void {
  const said = `No transcript for session ${short(o.session)}: Claude Code may have cleaned it up, or it is a teammate's.`;
  void vscode.window.showWarningMessage(o.gist ? `${said} The gist: “${o.gist}”` : said);
}

/**
 * ADR 20261217-192328: Go to origin opens the session at the message a term was proposed in, a
 * decision settled in or a ticket first cited in; given no origin, that of what is
 * under the editor's cursor. A note above the message names what it is the origin
 * of. An old ADR names only the start of its session and its decision's number:
 * the message is found where that number was settled, else the session opens at
 * its start, the note saying so. Without the transcript, the gist shows.
 */
export async function goToOrigin(origin?: Origin): Promise<void> {
  const o = origin ?? (await originAtCursor());
  if (!o?.session) {
    void vscode.window.showInformationMessage("Go to origin: put the cursor on a term, an ADR or a ticket that records where it came from.");
    return;
  }
  const cwd = projectDir();
  const session = await sessionNamed(cwd, o.session);
  if (!session) return transcriptGone(o);
  const message = o.message ?? (o.number !== undefined ? await settledIn(cwd, session, o.number) : undefined);
  await openSession(session, message, undefined, o, originNote(o, Boolean(message)));
}

/** The message decision N of SESSION's ledger was settled in, read from its transcript. */
async function settledIn(cwd: string, session: string, n: number): Promise<string | undefined> {
  const messages = await sessionMessages(session, cwd);
  return settledAt(messages as unknown as TranscriptMessage[], n);
}

/**
 * Opens a session at a message (a transcript uuid or a panel entry id). The main
 * conversation shows in its panel; any other session opens read-only beside it.
 * FROM is the origin it was opened for, whose gist shows when the transcript is gone,
 * and NOTE the band above the message, or at the start without one, saying so.
 */
export async function openSession(sessionId: string, messageId?: string, revived?: vscode.WebviewPanel, from?: Origin, note?: string): Promise<void> {
  const cwd = projectDir();
  const main = ConversationPanel.current;
  if (main?.mainSessionId === sessionId || (!main && new Conversations(globalState(), cwd).main()?.sessionId === sessionId)) {
    revived?.dispose();
    const panel = ConversationPanel.show(context);
    if (messageId || note) panel.revealEntry(messageId ?? "", undefined, note);
    return;
  }
  const open = SessionView.views.get(sessionId);
  if (open) {
    revived?.dispose();
    open.reveal(messageId, undefined, note);
    return;
  }
  const loaded = await load(cwd, sessionId).catch((err: Error) => {
    log(`could not read session ${sessionId}: ${err.message}`);
    return undefined;
  });
  if (!loaded) {
    revived?.dispose();
    if (from) transcriptGone(from);
    else void vscode.window.showWarningMessage(`No transcript for session ${short(sessionId)}: Claude Code may have cleaned it up.`);
    return;
  }
  const view = new SessionView(cwd, loaded, revived);
  if (messageId || note) view.reveal(messageId, undefined, note);
}

/**
 * ADR 20261218-170606: a message of a side discussion opens in its side panel, at
 * S1.MN, from the conversation it belongs to, which opens too when it is not the
 * main one. False when no conversation here has that side discussion.
 */
export async function openSideMessage(sideSession: string, n: number): Promise<boolean> {
  const found = new Conversations(globalState(), projectDir()).ownerOfSide(sideSession);
  if (!found) return false;
  const main = ConversationPanel.current;
  if (main?.mainSessionId === found.owner || (!main && new Conversations(globalState(), projectDir()).main()?.sessionId === found.owner)) {
    ConversationPanel.show(context).openSideAt(found.id, n);
    return true;
  }
  if (!SessionView.views.has(found.owner)) await openSession(found.owner);
  const view = SessionView.views.get(found.owner);
  view?.openSideAt(found.id, n);
  return Boolean(view);
}

/** Brings back, after a restart, a side panel of a session open read-only: the session opens too, as it holds the side's state. */
export async function reviveSide(sessionId: string, sideId: number, panel: vscode.WebviewPanel): Promise<void> {
  if (!SessionView.views.has(sessionId)) await openSession(sessionId);
  const view = SessionView.views.get(sessionId);
  if (view) view.openSide(sideId, panel);
  else panel.dispose();
}

/** A session open read-only: what it said, its ledger's decisions, Continue, and side discussions forked from it (P42). */
class SessionView implements SideOwner {
  static readonly views = new Map<string, SessionView>();

  readonly cwd: string;
  /** Messages go to a session only once it is the main conversation: Continue. */
  readonly takesMessages = false;
  readonly contextUsage = undefined;
  private readonly loaded: Loaded;
  private readonly sidePanels = new Map<number, SidePanel>();
  private readonly panel: vscode.WebviewPanel;
  private readonly files: FileResolver;
  private snapshotNow: Snapshot;
  private stopWatching?: () => void;
  private ready = false;
  /** Where to scroll once the page has drawn the conversation. */
  private pending?: ToWebview;
  private disposed = false;
  private readonly disposables: vscode.Disposable[] = [];

  constructor(cwd: string, loaded: Loaded, revived?: vscode.WebviewPanel) {
    this.cwd = cwd;
    this.loaded = loaded;
    this.files = new FileResolver(cwd);
    const id = loaded.head.id;
    this.snapshotNow = { sessionId: id, project: cwd, terms: [], decisions: [] };
    const title = `${short(id)}: ${loaded.head.title.slice(0, 30)}${loaded.head.title.length > 30 ? "…" : ""}`;
    this.panel = revived ?? vscode.window.createWebviewPanel(SESSION_VIEW_TYPE, title, vscode.ViewColumn.Beside, webviewOptions(context.extensionUri));
    if (revived) this.panel.webview.options = webviewOptions(context.extensionUri);
    this.panel.title = title;
    this.panel.webview.html = webviewHtml(this.panel.webview, context.extensionUri, title);
    this.panel.onDidDispose(() => this.dispose(), null, this.disposables);
    this.panel.onDidChangeViewState((e) => e.webviewPanel.active && activated(this), null, this.disposables);
    this.panel.webview.onDidReceiveMessage((m: FromWebview) => this.receive(m), null, this.disposables);
    tickets.onDidChange(() => this.post({ type: "tickets", tickets: tickets.cards(), fetchCost: tickets.fetchCost() }), null, this.disposables);
    editorThemes.onDidChange(() => void this.postTheme(), null, this.disposables);
    documents.onDidChange(() => this.post({ type: "documents", items: documents.items }), null, this.disposables);
    SessionView.views.set(id, this);
    // Opened by the user, it is the one they look at; brought back on a restart, only if active.
    if (!revived || this.panel.active) activated(this);
    void this.watch();
  }

  // --- what the sidebar reads and does ------------------------------------------

  get snapshot(): Snapshot {
    return this.snapshotNow;
  }

  get history(): Entry[] {
    return this.loaded.saved.entries;
  }

  get sessions(): Set<string> {
    return new Set([this.loaded.head.id, ...(this.loaded.saved.sides ?? []).map((s) => s.sessionId)]);
  }

  get sides(): SideInfo[] {
    return (this.loaded.saved.sides ?? []).map((s) => sideInfo(s, false));
  }

  get listTitle(): string {
    return `Session ${short(this.loaded.head.id)}: ${this.loaded.head.title}`;
  }

  // --- what its side panels read and do ------------------------------------------

  get context(): vscode.ExtensionContext {
    return context;
  }

  /** Side discussions record decisions in this session's ledger (ADR 20261208-160110). */
  get mainSessionId(): string {
    return this.loaded.head.id;
  }

  get messages(): MessageGist[] {
    return messageGists(this.loaded.saved.entries);
  }

  showMessage(n: number): void {
    const entry = this.loaded.saved.entries.find((e) => e.kind === "user" && e.n === n);
    this.reveal(entry?.id);
  }

  sideChanged(): void {
    void this.saveSides();
    const sides = this.loaded.saved.sides ?? [];
    this.post({ type: "sides", sides: sides.map((s) => sideInfo(s)), view: this.view() });
    for (const p of this.sidePanels.values()) p.postSides(this.sides);
    listedChanged.fire();
  }

  /** A kept conversation keeps its sides with it; a transcript's are kept apart, by its session. */
  private saveSides(): Thenable<void> {
    const conversations = new Conversations(globalState(), this.cwd);
    const { saved, head } = this.loaded;
    return head.source === "panel" ? conversations.update(saved) : conversations.saveSides(saved.sessionId, saved.sides);
  }

  noteToolResult(tool: string, input: Record<string, unknown>, text: string): void {
    noteTicketRead(tool, input, text);
  }

  handoffContext(anchorId: string): string {
    return digest(this.loaded.saved.entries, anchorId);
  }

  openFile(path: string, line?: number): Promise<void> {
    return openProjectFile(this.cwd, path, line);
  }

  resolveFiles(names: string[]): Promise<Record<string, string | null>> {
    return this.files.resolveAll(names.slice(0, 200));
  }

  completeFiles(query: string): Promise<Completion[]> {
    return this.files.complete(query);
  }

  showTicketGraph(key: string): void {
    showTicketGraph(context, key);
  }

  attach(_attachment: Attachment): void {
    void vscode.window.showInformationMessage(`Continue session ${short(this.loaded.head.id)} to bring a side discussion back: it takes no messages while open read-only.`);
  }

  forgetSidePanel(id: number): void {
    this.sidePanels.delete(id);
  }

  run(text: string): Promise<void> {
    return this.answer(text.trim());
  }

  revealEntry(entryId: string, side?: number, note?: string): void {
    this.reveal(entryId, side, note);
  }

  /** Opens a side panel for one of this session's side discussions, or brings its panel forward. */
  openSide(id: number, panel?: vscode.WebviewPanel): void {
    const side = this.loaded.saved.sides?.find((s) => s.id === id);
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

  openSideAt(id: number, n: number): void {
    this.openSide(id);
    this.sidePanels.get(id)?.showMessage(n);
  }

  /** The Discuss hint: a fork reads the session up to the passage's turn, mostly cached. */
  private costs(): Costs {
    return { discuss: `reads ${formatTokens(tokens(this.loaded.saved.entries.map((e) => e.text).join("\n")))} tokens or fewer` };
  }

  /**
   * ADR 20261216-144053 (amended): Discuss forks this session at the end of the passage's turn, so Claude has
   * read the session up to there; the side discussion is this session's, and records
   * its decisions in this session's ledger. A session Claude Code no longer keeps
   * cannot be forked: the side discussion starts from a digest, as a handoff does.
   */
  private async discuss(entryId: string, quote: string): Promise<void> {
    const saved = this.loaded.saved;
    const sides = (saved.sides ??= []);
    const id = sides.reduce((max, s) => Math.max(max, s.id), 0) + 1;
    let mode: Side["mode"] = "fork";
    let sessionId: string = randomUUID();
    let started = false;
    try {
      const upTo = forkPointAfter(saved.entries, entryId, (await sessionMessages(saved.sessionId, this.cwd)) as unknown as TranscriptMessage[]);
      sessionId = await forkSession(saved.sessionId, this.cwd, upTo);
      started = true;
    } catch (err) {
      log(`fork of session ${saved.sessionId} failed, using a handoff: ${(err as Error).message}`);
      mode = "handoff";
    }
    try {
      ensureLedger((await locate(this.cwd, saved.sessionId)).decisions, saved.sessionId);
    } catch (err) {
      log(`could not create the ledger of session ${saved.sessionId}: ${(err as Error).message}`);
    }
    sides.push({ id, anchorId: entryId, quote: quote.slice(0, 2000), mode, status: "open", sessionId, started, entries: [] });
    log(`side discussion S${id} of session ${saved.sessionId}: ${mode}, session ${sessionId}`);
    this.sideChanged();
    this.openSide(id);
  }

  /** Shows the view at an entry or a transcript message; NOTE, a band saying why, goes above it, or at the start. */
  reveal(entryOrMessage?: string, side?: number, note?: string): void {
    this.panel.reveal();
    if (!entryOrMessage && !note) return;
    const found = entryOrMessage ? target(this.cwd, this.loaded, entryOrMessage) : Promise.resolve(undefined);
    void found.then((entryId) => {
      if (!entryId && !note) return;
      const message: ToWebview = { type: "reveal", entryId: entryId ?? "", ...(side ? { side } : {}), ...(note ? { note } : {}) };
      if (this.ready) this.post(message);
      else this.pending = message;
    });
  }

  /** The session's own ledger, so its decisions get hover cards. */
  private async watch(): Promise<void> {
    const id = this.loaded.head.id;
    const where = await locate(this.cwd, id);
    if (this.disposed) return;
    // Ticket records sit beside the ledgers; the main panel points the store there too.
    if (!ConversationPanel.current) {
      tickets.open(join(dirname(dirname(where.decisions)), "tickets"), this.cwd);
      documents.open(this.cwd);
      termIndex.open(this.cwd, where.terms);
    }
    // The tickets it cites, for the sidebar's list. Fetches nothing.
    const { saved } = this.loaded;
    for (const e of saved.entries) citeTickets(e, saved.sessionId, undefined, false);
    for (const side of saved.sides ?? []) for (const e of side.entries) citeTickets(e, side.sessionId, side.id, false);
    const apply = (s: Snapshot) => {
      this.snapshotNow = s;
      this.post({ type: "snapshot", snapshot: s });
      for (const p of this.sidePanels.values()) p.postSnapshot(s);
      listedChanged.fire();
    };
    apply(await readSnapshot(id, this.cwd, where));
    if (!this.disposed) this.stopWatching = watchSnapshot(id, this.cwd, where, apply);
  }

  private view(): View {
    return { kind: "session", session: this.loaded.head };
  }

  private sendInit(): void {
    const { saved } = this.loaded;
    this.post({
      type: "init",
      view: this.view(),
      entries: saved.entries,
      snapshot: this.snapshotNow,
      settings: settings(),
      busy: false,
      activity: [],
      sides: (saved.sides ?? []).map((s) => sideInfo(s)),
      attachments: [],
      costs: this.costs(),
      documents: documents.items,
    });
    this.post({ type: "tickets", tickets: tickets.cards(), fetchCost: tickets.fetchCost() });
    void this.postTheme();
    this.ready = true;
    if (this.pending) {
      this.post(this.pending);
      this.pending = undefined;
    }
  }

  private async postTheme(): Promise<void> {
    this.post({ type: "theme", ...(await editorThemes.forPage()) });
  }

  private post(message: ToWebview): void {
    if (this.disposed) return;
    void this.panel.webview.postMessage(message);
  }

  private async receive(m: FromWebview): Promise<void> {
    switch (m.type) {
      case "ready":
        this.sendInit();
        return;
      case "continue":
        await this.continue();
        return;
      case "send":
        await this.answer(m.text.trim());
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
        await openProjectFile(this.cwd, m.path, m.line);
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
      case "cardLook":
        setCardLook(m.look);
        return;
      case "resolveFiles":
        this.post({ type: "files", found: await this.files.resolveAll(m.names.slice(0, 200)) });
        return;
      case "openSide":
        this.openSide(m.id);
        return;
      case "openMessage": {
        // The page scrolls to this session's own M7; S1.M3 opens its side discussion there.
        const at = parseMessageKey(m.key);
        if (at?.side) this.openSideAt(at.side, at.n);
        return;
      }
      case "discuss":
        await this.discuss(m.entryId, m.quote);
        return;
      case "proposeTerm":
        // A session open read-only has no next message to tell Claude with.
        await askProposeTerm(this.cwd, this.snapshot.sessionId, m.quote, this.snapshot.terms);
        return;
      case "fetchTicket":
        await tickets.fetch(m.key);
        return;
      case "listChildren":
        await tickets.listChildren(m.key);
        return;
      case "ticketGraph":
        showTicketGraph(context, m.key);
        return;
      case "toolCall":
        this.post({ type: "toolCall", id: m.id, detail: await toolCall(m.id, this.cwd, this.sessions) });
        return;
    }
  }

  /**
   * An answer from a hover card: `/dec N …` or `/terms N …`, run against this
   * session's ledger and the project's term list. The cards update from the files.
   */
  private async answer(text: string): Promise<void> {
    const c = parseCommand(text);
    // Nothing here talks to Claude, so `sync`, `scan` and `promote` wait for Continue.
    if (!c) return;
    if (needsClaude(c)) {
      void vscode.window.showInformationMessage(`Continue this session to run ${text}: it needs Claude.`);
      return;
    }
    const done = await handleCommand(c, this.cwd, this.loaded.head.id);
    log(`${text} in session ${short(this.loaded.head.id)}: ${done.output.trim()}`);
  }

  /**
   * Makes this session the main conversation. It resumes the same session, so
   * its ledger and message numbers carry on, unless something else wrote the
   * transcript in the last few minutes: then it continues a copy, with a copy of
   * the ledger, and says why.
   */
  private async continue(): Promise<void> {
    const main = ConversationPanel.show(context);
    if (main.isBusy) {
      void vscode.window.showWarningMessage("Claude is working in the main conversation. Stop it or let it finish, then Continue.");
      return;
    }
    const conversations = main.conversations;
    const id = this.loaded.head.id;
    let saved: Saved = structuredClone(this.loaded.saved);
    let forked = false;
    // A session only the origin archive has goes back where Claude Code resumes it from.
    await restoreTranscript(id, this.cwd).catch((err: Error) => log(`could not restore session ${id} from the archive: ${err.message}`));
    const { getSessionInfo } = await loadSdk();
    const info = await getSessionInfo(id, { dir: this.cwd }).catch(() => undefined);
    const now = Date.now();
    if (info && mustFork(info.lastModified, now, conversations.archivedAt(id))) {
      try {
        const copy = await forkSession(id, this.cwd);
        const [from, to] = await Promise.all([locate(this.cwd, id), locate(this.cwd, copy)]);
        copyLedger(from.decisions, to.decisions, copy);
        saved = { ...saved, sessionId: copy, started: true };
        forked = true;
        saved.entries.push({
          id: randomUUID(),
          kind: "status",
          text: `Continued as a copy, session ${short(copy)}: session ${short(id)} changed ${ago(info.lastModified, now)}, so it may still be open in a terminal, and two writers would garble its transcript. Its decisions were copied too.`,
        });
        log(`continued session ${id} as a copy ${copy}: it changed ${ago(info.lastModified, now)}`);
      } catch (err) {
        void vscode.window.showErrorMessage(`Could not copy session ${short(id)}: ${(err as Error).message}`);
        return;
      }
    } else log(`continued session ${id}`);
    // A copy leaves the original as it was, kept or not.
    if (!forked) await conversations.take(id);
    // Its side discussions go with it, kept from now on with the main conversation.
    await conversations.saveSides(id, undefined);
    for (const p of [...this.sidePanels.values()]) p.close();
    this.panel.dispose();
    await main.adopt(saved);
  }

  private dispose(): void {
    this.disposed = true;
    SessionView.views.delete(this.loaded.head.id);
    for (const p of [...this.sidePanels.values()]) p.close();
    closed(this);
    this.stopWatching?.();
    for (const d of this.disposables) d.dispose();
  }
}
