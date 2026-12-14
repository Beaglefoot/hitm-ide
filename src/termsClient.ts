// Starts the terms language server (src/termsServer.ts) for Markdown files:
// hover cards, go to definition and find references for the term list's words;
// hover cards and go to definition for document references, tickets and file
// paths (P68), drawn as the panel draws their cards. In any other file, a commit
// message included, the references in its comments (P89), or in a language the
// server does not know, the decisions it cites (P36): their cards and colours; and
// the term words in its comments, code names split (P29), with their cards,
// colours and diagnostics, and a quick fix that renames a code name with a retired
// word through the language's own rename. On a term's card and in find references,
// the names declared in the code that hold its words, from the language servers
// (P93, src/codeNames.ts). Here
// too, outside the server's
// documents: completion of decisions in Source Control's commit message box, and
// `ADR id` in the terminal as a link to its file.
//
// Near matches are drawn here as the conversation panel draws them: a dotted
// underline across the whole match. VS Code draws a Hint diagnostic only as three
// dots under its start, and would draw them under the underline too, so the
// server's near-match hints are kept out of VS Code's diagnostics and drawn as a
// decoration, with the hint's text as its hover; Ctrl+. still gets them, so the
// server offers its quick fixes. Another editor gets the hints as the server
// sends them and shows them its own way.
//
// References (P68) are coloured as the panel colours them, in the theme's link and
// error colours. A semantic token's colour cannot name a theme colour, so the
// server's reference tokens are taken out of what VS Code colours and drawn here
// as decorations; another editor colours the tokens its own way. In code, term
// words are decorations too, in the colours editor.semanticTokenColorCustomizations
// gives Markdown's, since semantic tokens there would take the language's away.

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import * as vscode from "vscode";
import { LanguageClient, TransportKind, type Location, type ServerOptions } from "vscode-languageclient/node";
import { binary } from "./core/commands.ts";
import {
  buttonSvg,
  defaultLook,
  HOVER_COMMANDS,
  hintHover,
  pillSvg,
  type RefAt,
  refHover,
  retiredHover,
  type StateColours,
  type TicketActions,
  termHover,
  themeLook,
  type CardImage,
  type CardImages,
  type CardLook,
  type HoverPlace,
} from "./core/hoverCard.ts";
import { codeNames, codeNamesWithin, HOVER_BUDGET_MS, nameLocations, registerCodeNames } from "./codeNames.ts";
import { namePlaces, type CodeName } from "./core/codeNames.ts";
import type { FileItems } from "./core/fileItems.ts";
import type { NearHit } from "./core/nearMatch.ts";
import { decodeTokens, encodeTokens, isRetired, REF_TOKEN_TYPES, type Place, type Spread, TOKEN_TYPES } from "./core/termMatch.ts";
import type { TermEntry } from "./core/types.ts";
import { neighbours, type TicketRecord } from "./core/tickets.ts";
import { editorThemes } from "./theme.ts";
import { showTicketGraph } from "./ticketGraph.ts";
import { tickets } from "./tickets.ts";

/** What the server says about the word under a hover, to draw its card (hitm/cardAt). */
interface CardAt {
  entry: TermEntry;
  word: string;
  matched: string;
  spread: Spread;
  /** The project's folder, where its code names are looked for (P93). */
  root: string;
}

/** What a near-match hint carries for its card. */
type NearData = Pick<NearHit, "entry" | "word" | "matched" | "kind">;

/**
 * A hover card as the panel draws it (src/core/hoverCard.ts): HTML a hover
 * accepts, trusted to run only the card's own commands.
 */
function cardMarkdown(value: string): vscode.MarkdownString {
  const md = new vscode.MarkdownString(value);
  md.supportHtml = true;
  md.isTrusted = { enabledCommands: Object.values(HOVER_COMMANDS) };
  return md;
}

/**
 * The look the panel's cards are drawn with, as the panel's page reports it: the
 * colours and font VS Code gives it, overrides included. Until a page reports,
 * the theme file's colours, VS Code's defaults filling the gaps.
 */
let reported: CardLook | undefined;

/** Called by a panel with the colours and font its page is drawn with, so the editor's cards match. */
export function setCardLook(look: CardLook): void {
  reported = look;
}

/**
 * The panel's buttons and badges as images for the editor's hover cards, which
 * cannot pad a span: SVG files in the extension's storage, one per label and look.
 */
function cardImages(context: vscode.ExtensionContext): CardImages {
  const dir = join(context.globalStorageUri.fsPath, "hover-cards");
  const dark = () => vscode.window.activeColorTheme.kind !== vscode.ColorThemeKind.Light && vscode.window.activeColorTheme.kind !== vscode.ColorThemeKind.HighContrastLight;
  let fromTheme: CardLook = defaultLook(dark());
  const refresh = async () => {
    const theme = await editorThemes.current();
    fromTheme = themeLook(theme?.colors ?? {}, theme ? theme.type === "dark" : dark());
  };
  void refresh();
  // A new theme: the theme's colours until a panel reports the new look.
  context.subscriptions.push(
    editorThemes.onDidChange(() => {
      reported = undefined;
      void refresh();
    }),
  );
  const file = (drawn: { svg: string; width: number; height: number }): CardImage => {
    try {
      const path = join(dir, `${createHash("sha1").update(drawn.svg).digest("hex").slice(0, 16)}.svg`);
      if (!existsSync(path)) {
        mkdirSync(dir, { recursive: true });
        writeFileSync(path, drawn.svg);
      }
      return { src: vscode.Uri.file(path).toString(), width: drawn.width, height: drawn.height };
    } catch {
      return undefined; // The span, then.
    }
  };
  return {
    button: (label, primary) => file(buttonSvg(label, primary, reported ?? fromTheme)),
    pill: (label, colour) => file(pillSvg(label, colour, reported ?? fromTheme)),
  };
}

/** The panel's colours for states (webview/style.css), from the theme where it names them. */
async function stateColours(): Promise<StateColours> {
  const own = (await editorThemes.current())?.colors ?? {};
  return {
    ok: own["testing.iconPassed"] ?? "#73c991",
    warn: own["editorWarning.foreground"] ?? "#cca700",
    error: own.errorForeground ?? "#f48771",
    link: own["textLink.foreground"] ?? "#3794ff",
  };
}

function placeOf(document: vscode.TextDocument, line: number): HoverPlace {
  return { folder: dirname(document.uri.fsPath), uri: document.uri.toString(), line: line + 1 };
}

/**
 * Settle… on an open entry's hover card: pick the recommendation, another of its
 * words, or type the term, as the panel's box offers; then `terms N TERM`.
 */
async function settleTerm(folder: string, id: number, rec: string, others: string[]): Promise<void> {
  const another = "$(edit) Another term…";
  const items = [...new Set([rec, ...others].filter(Boolean))].map((label) => ({ label }));
  const picked = await vscode.window.showQuickPick([...items, { label: another }], { title: `Settle T${id}`, placeHolder: "The term for this idea" });
  if (!picked) return;
  const term = picked.label === another ? await vscode.window.showInputBox({ title: `Settle T${id}`, value: rec, prompt: "The term for this idea" }) : picked.label;
  if (!term?.trim()) return;
  const error = await new Promise<string>((resolve) =>
    execFile(binary("terms"), [String(id), term.trim()], { cwd: folder, timeout: 10_000 }, (err, _out, stderr) => resolve(err ? stderr.trim() || err.message : "")),
  );
  if (error) void vscode.window.showErrorMessage(`terms ${id}: ${error}`);
}

/** The server's hints at near matches: its own diagnostics, at the Hint level, coded "near". */
function isNearMatch(d: vscode.Diagnostic): boolean {
  const code = typeof d.code === "object" ? d.code.value : d.code;
  return d.source === "terms" && code === "near" && d.severity === vscode.DiagnosticSeverity.Hint;
}

/** A retired word in a code name, as the server's diagnostic carries it: the name and the name with the term (P29). */
interface NameFix {
  name: string;
  to: string;
}

const RENAME_NAME = "hitm.terms.renameName";

function nameFixOf(d: vscode.Diagnostic): NameFix | undefined {
  const fix = (d as { data?: { rename?: NameFix } }).data?.rename;
  return d.source === "terms" && typeof fix?.name === "string" && typeof fix.to === "string" ? fix : undefined;
}

/**
 * Rename on a retired word in a code name, beside the server's Replace (P29): only
 * VS Code's client can ask the language's own rename, so another editor offers
 * Replace alone. Offered where the file's code has the name, which the rename
 * starts from.
 */
async function renameActions(document: vscode.TextDocument, diagnostics: readonly vscode.Diagnostic[]): Promise<vscode.CodeAction[]> {
  const seen = new Set<string>();
  const actions: vscode.CodeAction[] = [];
  const fixes = diagnostics.map(nameFixOf);
  const comments = fixes.some(Boolean) ? await commentsOf(document) : undefined;
  for (const [i, d] of diagnostics.entries()) {
    const fix = fixes[i];
    if (!fix || seen.has(fix.name) || !namePlaces(document.getText(), comments, fix.name).code.length) continue;
    seen.add(fix.name);
    // ADR 20261209-110849: only this client can ask the language's own rename, so it adds the fix.
    const action = new vscode.CodeAction(`Rename "${fix.name}" to "${fix.to}" in the code and its comments`, vscode.CodeActionKind.QuickFix);
    action.diagnostics = [d];
    action.command = { title: action.title, command: RENAME_NAME, arguments: [document.uri, fix.name, fix.to] };
    actions.push(action);
  }
  return actions;
}

/**
 * Renames NAME to TO with the language's own rename, from the first place in the
 * file's code it accepts (a place in a string it refuses), then writes TO for NAME
 * in the comments of every file the rename changed, which a language's rename may
 * leave alone.
 */
async function renameName(uri: vscode.Uri, name: string, to: string): Promise<void> {
  const document = await vscode.workspace.openTextDocument(uri);
  let edit: vscode.WorkspaceEdit | undefined;
  for (const offset of namePlaces(document.getText(), await commentsOf(document), name).code) {
    try {
      edit = await vscode.commands.executeCommand<vscode.WorkspaceEdit>("vscode.executeDocumentRenameProvider", uri, document.positionAt(offset), to);
    } catch {
      edit = undefined;
    }
    if (edit?.size) break;
    edit = undefined;
  }
  if (!edit) {
    void vscode.window.showWarningMessage(`The language cannot rename "${name}" here: Replace puts "${to}" in the comment.`);
    return;
  }
  if (!(await vscode.workspace.applyEdit(edit))) return;
  const comments = new vscode.WorkspaceEdit();
  for (const [changed] of edit.entries()) {
    const doc = await vscode.workspace.openTextDocument(changed);
    for (const offset of namePlaces(doc.getText(), await commentsOf(doc), name).comments) {
      comments.replace(changed, new vscode.Range(doc.positionAt(offset), doc.positionAt(offset + name.length)), to);
    }
  }
  if (comments.size) await vscode.workspace.applyEdit(comments);
}

/** A document's comments, as the terms server reads them with `terms comments` (P91); undefined when it has none it knows. */
async function commentsOf(document: vscode.TextDocument): Promise<string | undefined> {
  const client = running;
  if (!client) return undefined;
  const text = document.getText();
  const comments = await client.sendRequest<string | null>("hitm/comments", { uri: document.uri.toString(), text, language: document.languageId });
  return comments ?? undefined;
}

/** Fires when the server starts, and when the term list or what it reads changed, so what was found in files may have too (its hitm/codeTokensChanged). */
export const termsChanged = new vscode.EventEmitter<void>();

/** The running client, for the panel's requests. */
let running: LanguageClient | undefined;

/** What the server answers about a term the panel shows. */
interface TermAnswer {
  definition: Location | null;
  references: Location[];
  entry: TermEntry | null;
  root: string | null;
}

/**
 * Go to definition (P84) for term T<ID> of the project in FOLDER, as F12 on its
 * words in a document would; with REFERENCES, also every place they appear,
 * shown in the peek at the definition, as Shift+F12 would.
 */
export async function showTerm(folder: string, id: number, references: boolean): Promise<void> {
  const client = running;
  if (!client) return;
  const answer = await client.sendRequest<TermAnswer>("hitm/term", { folder, id, references });
  const definition = answer.definition && client.protocol2CodeConverter.asLocation(answer.definition);
  if (!definition) {
    void vscode.window.showWarningMessage(`T${id} is not in this project's term list.`);
    return;
  }
  await vscode.window.showTextDocument(definition.uri, { viewColumn: vscode.ViewColumn.One, selection: definition.range });
  if (!references) return;
  const places = answer.references.map((l) => client.protocol2CodeConverter.asLocation(l));
  const names = answer.entry && answer.root ? await nameLocations(await codeNames(answer.root, answer.entry)) : [];
  await vscode.commands.executeCommand("editor.action.showReferences", definition.uri, definition.range.start, [...places, ...names]);
}

/**
 * The code names of term T<ID> of the project in FOLDER (P93), for the panel's
 * cards, which can wait for them and draw the card again.
 */
export async function codeNamesOfTerm(folder: string, id: number): Promise<CodeName[]> {
  const client = running;
  if (!client) return [];
  try {
    const answer = await client.sendRequest<TermAnswer>("hitm/term", { folder, id, references: false });
    return answer.entry && answer.root ? await codeNames(answer.root, answer.entry) : [];
  } catch {
    return [];
  }
}

/** What the open file at URI holds, for the Lists sidebar (P96); undefined before the server has it. */
export async function fileItemsOf(uri: string): Promise<FileItems | undefined> {
  const client = running;
  if (!client) return undefined;
  try {
    return (await client.sendRequest<FileItems | null>("hitm/fileItems", { uri })) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Opens a code name's declaration, from a link on a card. */
async function openCodeName(path: string, line: number, character: number): Promise<void> {
  const at = new vscode.Position(line, character);
  await vscode.window.showTextDocument(vscode.Uri.file(path), { viewColumn: vscode.ViewColumn.One, selection: new vscode.Range(at, at) });
}

type TicketAt = Extract<RefAt, { kind: "ticket" }>;

/** What a ticket's buttons need, from the window's tickets, which the panel's cards use too. */
function ticketActions(at: TicketAt): TicketActions {
  return {
    ...tickets.costs(at.key, at.card?.type?.value),
    fetching: tickets.isFetching(at.key),
    listing: tickets.isListing(at.key),
    linked: tickets.isOpen ? neighbours(tickets.all(), at.key).length > 0 : !!at.card?.links.length,
  };
}

/**
 * The tickets of the project whose record folder a card names, when no panel has
 * opened one yet: a button on a card in the editor works without the panel.
 */
function openTickets(root: string): void {
  if (!tickets.isOpen) tickets.open(join(root, ".claude", "tickets"), root);
}

/**
 * A button's work on a ticket, shown while it runs: a hover cannot be drawn again
 * while it is open, so a notification says what is being done, and the status bar
 * says when it is done, since the card shows the result only on the next hover.
 * STAMP is what the work changes on the record, to tell it did; a failure has its
 * own message, from the window's tickets.
 */
async function showWork(doing: string, done: string, key: string, stamp: (r: TicketRecord | undefined) => string | undefined, work: () => Promise<void>): Promise<void> {
  const before = stamp(tickets.get(key));
  await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: doing }, work);
  const after = stamp(tickets.get(key));
  if (after && after !== before) vscode.window.setStatusBarMessage(`$(check) ${done}: hover it again to see it`, 6000);
}

/**
 * F12 in any file: a ticket under the cursor opens in the browser, as the panel's
 * click opens it; anything else goes to its definition as F12 always does. A
 * definition provider cannot open a browser: VS Code also asks it while Cmd
 * hovers, which would open the page on a hover.
 */
async function goToDefinition(): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (editor && running) {
    const at = editor.selection.active;
    const { at: ref } = await running.sendRequest<{ at: RefAt | null }>("hitm/refAt", { uri: editor.document.uri.toString(), line: at.line, character: at.character });
    if (ref?.kind === "ticket" && ref.url) {
      await vscode.env.openExternal(vscode.Uri.parse(ref.url));
      return;
    }
  }
  await vscode.commands.executeCommand("editor.action.revealDefinition");
}

/** A decision as the server lists it, for completion and the terminal's links (P36). */
interface DecisionInfo {
  id: string;
  title: string;
  status: string;
  replaced: boolean;
  uri: string;
  line: number;
}

/** The decisions of the project a document or a folder is in; none before the server runs. */
async function decisionsFor(where: { uri: string } | { folder: string }): Promise<DecisionInfo[]> {
  if (!running) return [];
  try {
    return await running.sendRequest<DecisionInfo[]>("hitm/decisions", where);
  } catch {
    return [];
  }
}

async function openAt(uri: vscode.Uri, line: number): Promise<void> {
  const at = new vscode.Position(line, 0);
  await vscode.window.showTextDocument(uri, { selection: new vscode.Range(at, at) });
}

/** `ADR`, then what is typed after it: some of an id, or a word of a title. */
const TYPING_ADR = /(?<![\p{L}\p{N}_/.~-])ADR(?:[ \u00a0]([\p{L}\p{N}_-]*))?$/iu;

/**
 * Completion in a commit message (P36), once `ADR` is typed: the project's
 * decisions whose id starts with what follows it or whose title has it, active
 * ones first. It inserts `ADR id`, the form a commit is read in outside HITM.
 */
async function decisionCompletions(document: vscode.TextDocument, position: vscode.Position): Promise<vscode.CompletionItem[]> {
  const before = document.lineAt(position.line).text.slice(0, position.character);
  const typed = TYPING_ADR.exec(before);
  if (!typed) return [];
  const query = (typed[1] ?? "").toLowerCase();
  const range = new vscode.Range(position.line, typed.index, position.line, position.character);
  const found = (await decisionsFor({ uri: document.uri.toString() })).filter((d) => d.id.startsWith(query) || d.title.toLowerCase().includes(query));
  return found.map((d) => {
    const item = new vscode.CompletionItem({ label: d.title, description: `ADR ${d.id}${d.replaced ? " · replaced" : ""}` }, vscode.CompletionItemKind.Reference);
    item.insertText = `ADR ${d.id}`;
    item.range = range;
    // Matched here already, so VS Code keeps every one.
    item.filterText = typed[0];
    item.sortText = `${d.replaced ? 1 : 0}${d.id}`;
    return item;
  });
}

interface DecisionLink extends vscode.TerminalLink {
  decision: DecisionInfo;
}

/** The decisions of each folder a terminal is in, kept briefly: a hover asks for the links of every line shown. */
const terminalDecisions = new Map<string, { at: number; list: Promise<DecisionInfo[]> }>();

/** The folder a terminal is in: where its shell says it is, else where it started, else the workspace's first folder. */
function terminalFolder(terminal: vscode.Terminal): string | undefined {
  const cwd = terminal.shellIntegration?.cwd ?? ("cwd" in terminal.creationOptions ? terminal.creationOptions.cwd : undefined);
  if (cwd) return typeof cwd === "string" ? cwd : cwd.fsPath;
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

const ADR_IN_TERMINAL = /(?<![\p{L}\p{N}_/.~-])ADR[ \u00a0](\d{8}-\d{6})(?![\p{L}\p{N}_])/gu;

/** `ADR id` in the terminal, `git log` say, as a link to its file, where the file exists (P36). */
async function decisionLinks(context: vscode.TerminalLinkContext): Promise<DecisionLink[]> {
  const matches = [...context.line.matchAll(ADR_IN_TERMINAL)];
  const folder = matches.length ? terminalFolder(context.terminal) : undefined;
  if (!folder) return [];
  let cached = terminalDecisions.get(folder);
  if (!cached || Date.now() - cached.at > 5000) terminalDecisions.set(folder, (cached = { at: Date.now(), list: decisionsFor({ folder }) }));
  const decisions = await cached.list;
  return matches.flatMap((m) => {
    const decision = decisions.find((d) => d.id === m[1]);
    return decision ? [{ startIndex: m.index, length: m[0].length, tooltip: `Open ${decision.title}`, decision }] : [];
  });
}

export function registerTermsServer(context: vscode.ExtensionContext): void {
  const module = vscode.Uri.joinPath(context.extensionUri, "dist", "termsServer.cjs").fsPath;
  const server: ServerOptions = {
    run: { module, transport: TransportKind.stdio },
    debug: { module, transport: TransportKind.stdio, options: { execArgv: ["--nolazy", "--inspect=6011"] } },
  };

  const images = cardImages(context);
  registerCodeNames(context);
  /** The near-match hints of each document, by its URI, as the server last sent them. */
  const near = new Map<string, vscode.Diagnostic[]>();
  const look = vscode.window.createTextEditorDecorationType({
    borderStyle: "none none dotted none",
    borderWidth: "0 0 1px 0",
    borderColor: new vscode.ThemeColor("editorHint.foreground"),
  });
  // A near match's hover is its card, from what its hint carries; its text alone without it.
  const draw = (editor: vscode.TextEditor) =>
    editor.setDecorations(
      look,
      (near.get(editor.document.uri.toString()) ?? []).map((d) => {
        const data = (d as { data?: NearData }).data;
        return { range: d.range, hoverMessage: data?.entry ? cardMarkdown(hintHover(data, placeOf(editor.document, d.range.start.line), images)) : d.message };
      }),
    );

  /** Each document's reference tokens, by its URI, as the server last sent them; in code, its term words' too (P29). */
  const refs = new Map<string, Array<Place & { type: number }>>();
  const link = new vscode.ThemeColor("textLink.foreground");
  const refLooks = new Map<number, vscode.TextEditorDecorationType>([
    [TOKEN_TYPES.length + REF_TOKEN_TYPES.indexOf("hitmReference"), vscode.window.createTextEditorDecorationType({ color: link })],
    [TOKEN_TYPES.length + REF_TOKEN_TYPES.indexOf("hitmTicket"), vscode.window.createTextEditorDecorationType({ color: link, fontWeight: "600" })],
    [
      TOKEN_TYPES.length + REF_TOKEN_TYPES.indexOf("hitmMissingReference"),
      vscode.window.createTextEditorDecorationType({ color: new vscode.ThemeColor("errorForeground"), textDecoration: "underline wavy" }),
    ],
  ]);
  // Term words in code (P29), in the colours their semantic tokens have in Markdown, made again when those change.
  // ADR 20261208-160152: a term word has its kind's colour in code too, from the same settings.
  const termLooks = new Map<number, vscode.TextEditorDecorationType>();
  const makeTermLooks = () => {
    for (const look of termLooks.values()) look.dispose();
    termLooks.clear();
    const colours = editorThemes.termColors();
    const of = { hitmTerm: colours.term, hitmRetiredWord: colours.retired, hitmOpenWord: colours.open };
    TOKEN_TYPES.forEach((type, i) => {
      const color = of[type];
      if (color) termLooks.set(i, vscode.window.createTextEditorDecorationType({ color }));
    });
  };
  makeTermLooks();
  const drawRefs = (editor: vscode.TextEditor) => {
    const mine = refs.get(editor.document.uri.toString()) ?? [];
    for (const [type, look] of [...refLooks, ...termLooks]) {
      editor.setDecorations(
        look,
        mine.filter((t) => t.type === type).map((t) => new vscode.Range(t.line, t.start, t.line, t.end)),
      );
    }
  };

  const client = new LanguageClient("hitm.terms", "HITM terms", server, {
    // Every file, for the decisions it cites; the server colours Markdown alone. And
    // Source Control's commit message box.
    documentSelector: [{ scheme: "file" }, { scheme: "vscode-scm" }],
    // hitm.ticketUrl and hitm.ticketPrefixes: the server asks for them, and hears when they change.
    synchronize: { configurationSection: "hitm" },
    middleware: {
      handleDiagnostics(uri, diagnostics, next) {
        near.set(uri.toString(), diagnostics.filter(isNearMatch));
        next(uri, diagnostics.filter((d) => !isNearMatch(d)));
        for (const editor of vscode.window.visibleTextEditors) if (editor.document.uri.toString() === uri.toString()) draw(editor);
      },
      // A word's or a reference's hover is its card as the panel draws it; the server's Markdown when it has none.
      async provideHover(document, position, token, next) {
        const plain = await next(document, position, token);
        if (!plain || !running) return plain;
        const where = { uri: document.uri.toString(), line: position.line, character: position.character };
        const card = await running.sendRequest<CardAt | null>("hitm/cardAt", where);
        if (!card) {
          const { at } = await running.sendRequest<{ at: RefAt | null }>("hitm/refAt", where);
          return at ? new vscode.Hover(cardMarkdown(refHover(at, await stateColours(), images, at.kind === "ticket" ? ticketActions(at) : undefined)), plain.range) : plain;
        }
        const at = placeOf(document, position.line);
        const colours = editorThemes.termColors();
        // The code names that came in time (P93); a hover cannot be drawn again, so the next one has the rest.
        const names = await codeNamesWithin(card.root, card.entry, HOVER_BUDGET_MS);
        const value = isRetired(card.entry, card.word)
          ? retiredHover(card.entry, card.matched, card.spread, colours, at, images, names)
          : termHover(card.entry, card.spread, colours, at, images, names);
        return new vscode.Hover(cardMarkdown(value), plain.range);
      },
      // Find references on a term word: the places `terms where` counts, then the
      // code names that hold its words (P93), which only this client can ask for.
      async provideReferences(document, position, options, token, next) {
        const found = (await next(document, position, options, token)) ?? [];
        if (!running) return found;
        const card = await running.sendRequest<CardAt | null>("hitm/cardAt", { uri: document.uri.toString(), line: position.line, character: position.character });
        if (!card || token.isCancellationRequested) return found;
        return [...found, ...(await nameLocations(await codeNames(card.root, card.entry)))];
      },
      // Reference tokens become decorations in the theme's colours; term tokens stay.
      async provideDocumentSemanticTokens(document, token, next) {
        const tokens = await next(document, token);
        if (!tokens) return tokens;
        const all = decodeTokens(tokens.data);
        const isRef = (t: { type: number }) => t.type >= TOKEN_TYPES.length;
        const uri = document.uri.toString();
        refs.set(uri, all.filter(isRef));
        for (const editor of vscode.window.visibleTextEditors) if (editor.document.uri.toString() === uri) drawRefs(editor);
        return new vscode.SemanticTokens(Uint32Array.from(encodeTokens(all.filter((t) => !isRef(t)))), tokens.resultId);
      },
      // The hints left out of VS Code's diagnostics go to the server with the
      // request, as VS Code would send them, so it offers their quick fixes.
      // And a code name with a retired word gets Rename, which only this client can offer (P29).
      async provideCodeActions(document, range, context, token, next) {
        const hints = (near.get(document.uri.toString()) ?? []).filter((d) => d.range.intersection(range));
        const actions = (await next(document, range, hints.length ? { ...context, diagnostics: [...context.diagnostics, ...hints] } : context, token)) ?? [];
        return [...actions, ...(await renameActions(document, [...context.diagnostics, ...hints]))];
      },
    },
  });
  context.subscriptions.push(
    vscode.commands.registerCommand("hitm.goToDefinition", () => goToDefinition()),
    vscode.languages.registerCompletionItemProvider([{ language: "scminput" }, { language: "git-commit" }], { provideCompletionItems: decisionCompletions }, " "),
    vscode.window.registerTerminalLinkProvider({
      provideTerminalLinks: decisionLinks,
      handleTerminalLink: (link: DecisionLink) => openAt(vscode.Uri.parse(link.decision.uri), link.decision.line),
    }),
    vscode.commands.registerCommand(HOVER_COMMANDS.fetchTicket, (root: string, key: string) => {
      openTickets(root);
      return showWork(`Fetching ${key}…`, `Fetched ${key}`, key, (r) => r?.fetched, () => tickets.fetch(key));
    }),
    vscode.commands.registerCommand(HOVER_COMMANDS.listChildren, (root: string, key: string) => {
      openTickets(root);
      return showWork(`Listing the children of ${key}…`, `Listed the children of ${key}`, key, (r) => r?.childrenListed, () => tickets.listChildren(key));
    }),
    vscode.commands.registerCommand(HOVER_COMMANDS.ticketGraph, (root: string, key: string) => {
      openTickets(root);
      showTicketGraph(context, key);
    }),
    vscode.commands.registerCommand(HOVER_COMMANDS.show, (folder: string, id: number, references: boolean) => showTerm(folder, id, references)),
    vscode.commands.registerCommand(HOVER_COMMANDS.openCodeName, (path: string, line: number, character: number) => openCodeName(path, line, character)),
    vscode.commands.registerCommand(RENAME_NAME, (uri: vscode.Uri, name: string, to: string) => renameName(uri, name, to)),
    vscode.commands.registerCommand(HOVER_COMMANDS.settle, (folder: string, id: number, rec: string, others: string[]) => settleTerm(folder, id, rec, others)),
    look,
    ...refLooks.values(),
    { dispose: () => termLooks.forEach((l) => l.dispose()) },
    editorThemes.onDidChange(() => {
      makeTermLooks();
      vscode.window.visibleTextEditors.forEach(drawRefs);
    }),
    vscode.window.onDidChangeVisibleTextEditors((editors) =>
      editors.forEach((editor) => {
        draw(editor);
        drawRefs(editor);
      }),
    ),
    vscode.workspace.onDidCloseTextDocument((doc) => {
      near.delete(doc.uri.toString());
      refs.delete(doc.uri.toString());
    }),
    { dispose: () => void client.stop() },
  );
  // A file that is not Markdown: the references it cites, coloured as Markdown's
  // are (P36, P89), and the term words in its comments (P29), from the server's own
  // request rather than semantic tokens.
  const pending = new Map<string, ReturnType<typeof setTimeout>>();
  const colourCode = async (document: vscode.TextDocument) => {
    if (document.languageId === "markdown" || document.uri.scheme !== "file") return;
    const uri = document.uri.toString();
    let tokens: Array<Place & { type: number }>;
    try {
      tokens = await client.sendRequest("hitm/codeTokens", { uri });
    } catch {
      return;
    }
    refs.set(uri, tokens);
    for (const editor of vscode.window.visibleTextEditors) if (editor.document.uri.toString() === uri) drawRefs(editor);
  };
  const colourVisible = () => new Set(vscode.window.visibleTextEditors.map((e) => e.document)).forEach((d) => void colourCode(d));
  context.subscriptions.push(
    vscode.window.onDidChangeVisibleTextEditors(colourVisible),
    vscode.workspace.onDidChangeTextDocument(({ document }) => {
      if (document.languageId === "markdown" || document.uri.scheme !== "file") return;
      const uri = document.uri.toString();
      clearTimeout(pending.get(uri));
      pending.set(uri, setTimeout(() => (pending.delete(uri), void colourCode(document)), 300));
    }),
    client.onNotification("hitm/codeTokensChanged", () => {
      colourVisible();
      termsChanged.fire();
    }),
  );
  running = client;
  // Once it runs, what was asked of it before (the sidebar's file, P96) is asked again.
  void client.start().then(() => {
    colourVisible();
    termsChanged.fire();
  }, () => undefined);
}
