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
// (P93, src/codeNames.ts). A term is renamed here (P28), on F2 and from its card,
// its code names too, and the files named after it with their imports (P97),
// through one Refactor Preview. Here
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
import { rmdir } from "node:fs/promises";
import { basename, dirname, extname, join, relative } from "node:path";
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
import { codeNames, codeNamesWithin, HOVER_BUDGET_MS, nameLocations, registerCodeNames, wakeLanguages } from "./codeNames.ts";
import { bareName, isName, namePlaces, nameRules, renamedName, type CodeName } from "./core/codeNames.ts";
import type { FileItems } from "./core/fileItems.ts";
import { TRANSCRIPT_SCHEME } from "./core/indexPlaces.ts";
import type { NearHit } from "./core/nearMatch.ts";
import { decodeTokens, encodeTokens, isRetired, REF_TOKEN_TYPES, rules, type Place, type Spread, TOKEN_TYPES } from "./core/termMatch.ts";
import { filesLabel, groupLabel, IMPORTS_LABEL, isDecisionFile, stemOf, type RenameEdit } from "./core/termRename.ts";
import { termIndex } from "./termIndex.ts";
import type { Origin, TermEntry } from "./core/types.ts";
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

/** The term F2 renames at a place: its project and number (hitm/renameTarget). */
interface RenameTarget {
  folder: string;
  id: number;
}

/** What the server says a rename writes (hitm/renameEdit), or why it cannot be. */
interface RenameAnswer {
  problem?: string;
  files: Array<{ uri: string; edits: RenameEdit[] }>;
  /** The files to move, to their final paths, then the folders named after the term, deepest first; by URI (P97). */
  moves?: Move[];
  /** Those not moved, as another has the new name; relative to the root. */
  /** The files and folders left with their names, as the names they would get are taken. */
  taken?: Array<{ from: string; to: string }>;
  entry: TermEntry | null;
  root: string | null;
}

/** A file a rename moves, or a folder it renames, whose files move one by one; by URI. */
interface Move {
  from: string;
  to: string;
  folder: boolean;
}

/** Edits gathered for one Refactor Preview, each place written once. */
class RenameBuilder {
  readonly edit = new vscode.WorkspaceEdit();
  /** The preview's groups, by their labels, and the files it writes. */
  readonly labels = new Set<string>();
  readonly files = new Set<string>();
  private readonly taken = new Map<string, vscode.Range[]>();

  /** Adds an edit unless one already writes over its place: a language's rename may write a comment the server writes too. */
  add(uri: vscode.Uri, range: vscode.Range, text: string, metadata: vscode.WorkspaceEditEntryMetadata): void {
    const ranges = this.taken.get(uri.toString()) ?? [];
    if (ranges.some((r) => r.start.isBefore(range.end) && range.start.isBefore(r.end))) return;
    if (range.isEmpty && ranges.some((r) => r.isEqual(range))) return;
    ranges.push(range);
    this.taken.set(uri.toString(), ranges);
    this.edit.replace(uri, range, text, metadata);
    this.labels.add(metadata.label);
    this.files.add(uri.toString());
  }

  /** Renames FROM to TO: added after every text edit, which names files as they are now. */
  move(from: vscode.Uri, to: vscode.Uri, metadata: vscode.WorkspaceEditEntryMetadata): void {
    this.edit.renameFile(from, to, { overwrite: false }, metadata);
    this.labels.add(metadata.label);
    this.files.add(from.toString());
  }
}

/**
 * Renames term ID of the project in FOLDER to TO (P28): its places in Markdown and
 * code comments and its diagram labels, which the server finds as find references
 * does, and the code names in the code that hold it, each by its language's own
 * rename from its declaration. All are computed on the files as they are and shown
 * together in one Refactor Preview, where each can be unticked. Once applied,
 * `terms rename` makes TO the term and the old one retired. The index waits until
 * then, so a glossary sync does not see the glossary renamed before the list.
 */
/** Asks, in a modal, whether to rename without the files and folders TAKEN leaves with their names; Cancel stops the rename. */
async function goOnWithout(taken: Array<{ from: string; to: string }>): Promise<boolean> {
  const one = taken.length === 1;
  const message = one
    ? `${taken[0].from} keeps its name: ${taken[0].to} is taken.`
    : `${taken.length} files or folders keep their names, as their new names are taken.`;
  const detail = one
    ? "Rename or remove it first, or rename the rest without it."
    : `${taken.map((t) => `${t.from}: ${t.to} is taken`).join("\n")}\n\nRename or remove them first, or rename the rest without them.`;
  const go = one ? "Continue without it" : "Continue without them";
  return (await vscode.window.showWarningMessage(message, { modal: true, detail }, go)) === go;
}

async function renameTerm(folder: string, id: number, to: string): Promise<void> {
  const client = running;
  if (!client) return;
  const name = to.replace(/\s+/g, " ").trim();
  const answer = await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: `Finding the places of T${id}` }, () =>
    client.sendRequest<RenameAnswer>("hitm/renameEdit", { folder, id, to: name }),
  );
  if (answer.problem || !answer.entry || !answer.root) {
    void vscode.window.showWarningMessage(answer.problem ?? `T${id} is not in this project's term list.`);
    return;
  }
  const { entry, root } = answer;
  // Restricted Mode keeps the extensions that need trust from running, TypeScript's among them.
  if (!vscode.workspace.isTrusted) {
    renameLog("Restricted Mode: languages that need trust are off");
    void vscode.window.showWarningMessage(
      `This folder is in Restricted Mode, where some languages (TypeScript among them) do not run: their code names that hold "${entry.term}" are not in this rename. Trust the folder to have them renamed.`,
    );
  }
  // ADR 20261216-172621: a file whose new name is taken keeps its name; said before the preview, so it can be sorted out first.
  if (answer.taken?.length && !(await goOnWithout(answer.taken))) {
    renameLog("cancelled: a new name is taken");
    return;
  }
  // ADR 20261216-135424: every edit is computed on the files as they are, then applied together from one preview.
  const built = new RenameBuilder();
  // ADR 20261209-110849: a code name is renamed by its language's own rename, from its declaration.
  const failed = await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: `Renaming the code names of "${entry.term}"` }, () =>
    renameCodeNames(built, root, entry, name),
  );
  const moves = answer.moves ?? [];
  const importsLeft = moves.length
    ? await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: `Renaming the imports of the files named after "${entry.term}"` }, () =>
        renameImports(built, root, moves),
      )
    : [];
  // ADR 20261216-135425: always the preview, which VS Code opens only for edits that need confirmation.
  for (const file of answer.files) {
    const uri = vscode.Uri.parse(file.uri);
    for (const e of file.edits) {
      // ADR 20261216-174711: an edit that takes in the article before its place starts at the article, maybe on the line before.
      const from = e.from ?? e;
      built.add(uri, new vscode.Range(from.line, from.start, e.line, e.end), e.text, { label: groupLabel(e.group, entry.term), needsConfirmation: true });
    }
  }
  // ADR 20261216-172554: the files last, so every edit before names a file where it is now. A folder is
  // not renamed as one: each of its files moves to the renamed folder, so no edit names
  // a file under a folder another edit moved.
  for (const m of moves) {
    if (m.folder) continue;
    const from = vscode.Uri.parse(m.from);
    const to = vscode.Uri.parse(m.to);
    built.move(from, to, { label: filesLabel(entry.term), description: `${relative(root, from.fsPath)} → ${relative(root, to.fsPath)}`, needsConfirmation: true });
  }
  for (const t of answer.taken ?? []) renameLog(`${t.from}: not renamed, ${t.to} is taken`);
  renameLog(`T${id} "${entry.term}" → "${name}": ${[...built.labels].join("; ")} in ${built.files.size} files`);
  const release = await termIndex.hold();
  const hint = vscode.window.setStatusBarMessage(`$(info) Rename "${entry.term}": tick the changes to make, then Apply`);
  try {
    if (built.edit.size) {
      const applying = vscode.workspace.applyEdit(built.edit, { isRefactoring: true });
      // ADR 20261216-135425: HITM ticks every group but the other forms.
      void tickPreview([...built.labels], groupLabel("inflections", entry.term), built.files.size);
      const applied = await applying;
      renameLog(applied ? "applied" : "discarded");
      if (!applied) return;
      await removeEmptied(root, moves);
    }
    const { error } = await client.sendRequest<{ error: string }>("hitm/renamed", { folder: root, id, to: name });
    if (error) void vscode.window.showErrorMessage(`terms rename: ${error}`);
    else if (failed.length) void vscode.window.showWarningMessage(`The language could not rename ${failed.map((n) => `"${n}"`).join(", ")}: they keep "${entry.term}".`);
    if (importsLeft.length) void vscode.window.showWarningMessage(`The language could not rename the imports of ${importsLeft.join("; ")}: update them by hand.`);
  } finally {
    hint.dispose();
    release();
  }
}

/**
 * Ticks the Refactor Preview's groups, all but SKIP (the other forms, to tick by
 * hand), once it opens: VS Code leaves every edit that needs confirmation
 * unticked, and those are the only edits it previews. The preview takes the focus
 * when it opens, so its own commands tick a group from its row: grouped by type,
 * each group's row in turn, collapsed to reach the next. With one group the rows are the FILES.
 * Nothing is sent unless the preview's documents opened, so no other list is
 * touched; if this fails, the boxes are ticked by hand.
 */
async function tickPreview(labels: string[], skip: string, files: number): Promise<void> {
  if (!labels.some((l) => l !== skip)) return;
  const opened = await previewOpened();
  renameLog(opened ? `preview opened: ticking ${labels.filter((l) => l !== skip).join("; ")}` : "preview did not open in time: nothing ticked");
  if (!opened) return;
  const run = (command: string) => vscode.commands.executeCommand(command);
  const byType = labels.length > 1;
  if (byType) {
    await run("refactorPreview.groupByType");
    await new Promise((r) => setTimeout(r, 300));
  }
  await run("list.collapseAll");
  await run("list.focusFirst");
  // The preview orders its groups by label.
  const rows = byType ? [...labels].sort((a, b) => a.localeCompare(b)) : Array<string>(files).fill(labels[0]);
  for (const row of rows) {
    if (row !== skip) await run("refactorPreview.toggleCheckedState");
    // Collapsed again, should the preview have expanded it meanwhile, so the next row is the next group.
    await run("list.collapse");
    await run("list.focusDown");
  }
  await run("list.focusFirst");
}

/** Whether the Refactor Preview opened within a few seconds: it opens a document of its own for each file. */
function previewOpened(): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (opened: boolean) => {
      clearTimeout(timer);
      listener.dispose();
      // Its tree is filled just after.
      setTimeout(() => resolve(opened), opened ? 250 : 0);
    };
    const listener = vscode.workspace.onDidOpenTextDocument((d) => {
      if (d.uri.scheme === "vscode-bulkeditpreview-editor") done(true);
    });
    const timer = setTimeout(() => done(false), 10_000);
  });
}

/** Writes a step of a term rename to the HITM terms output, where a rename that went wrong can be followed. */
function renameLog(line: string): void {
  running?.outputChannel.appendLine(`[rename] ${line}`);
}

/** Adds the language's own rename of each code name that holds ENTRY's term; returns the names it could not rename. */
async function renameCodeNames(built: RenameBuilder, root: string, entry: TermEntry, to: string): Promise<string[]> {
  const named = nameRules(rules([entry]));
  const failed: string[] = [];
  const woken = await wakeLanguages(root);
  if (woken.length) renameLog(`started ${woken.join(", ")}`);
  const names = await codeNames(root, entry);
  renameLog(`code names of "${entry.term}": ${names.map((n) => `${n.name} (${n.word})`).join(", ") || "none"}`);
  for (const n of names) {
    if (n.word.toLowerCase() !== entry.term.toLowerCase()) continue;
    const bare = bareName(n.name);
    const renamed = renamedName(named, bare, entry.term, to);
    if (!renamed || renamed === bare) continue;
    if (!isName(renamed)) {
      renameLog(`${bare} → ${renamed}: not a name, left`);
      failed.push(bare);
      continue;
    }
    const [at] = await nameLocations([n]);
    let found: vscode.WorkspaceEdit | undefined;
    try {
      found = await vscode.commands.executeCommand<vscode.WorkspaceEdit>("vscode.executeDocumentRenameProvider", at.uri, at.range.start, renamed);
    } catch (e) {
      renameLog(`${bare} → ${renamed} at ${at.uri.fsPath}:${at.range.start.line + 1}:${at.range.start.character + 1}: ${e instanceof Error ? e.message : String(e)}`);
      found = undefined;
    }
    renameLog(`${bare} → ${renamed}: ${found ? [...found.entries()].map(([u, es]) => `${es.length} in ${u.fsPath}`).join(", ") || "no edits" : "failed"}`);
    if (!found?.size) {
      failed.push(n.name);
      continue;
    }
    const metadata = { label: "Code names, by the language's own rename", description: `${bare} → ${renamed}`, needsConfirmation: true };
    for (const [uri, edits] of found.entries()) for (const e of edits) built.add(uri, e.range, e.newText, metadata);
  }
  return failed;
}

/**
 * Adds, for each file MOVES renames, the imports of it its language's own rename
 * writes: the language renames an import of the file as a file, and gives the
 * edits to every import of it (TypeScript's does, from a quoted path). The file
 * itself is moved by the builder. Returns the files whose imports were found but
 * the language would not rename, with where they are imported, for a message; a
 * file no import names is just moved.
 */
async function renameImports(built: RenameBuilder, root: string, moves: Move[]): Promise<string[]> {
  // ADR 20261216-172601: a moved file's imports follow by the language's own rename of an import of it.
  const left: string[] = [];
  for (const m of moves) {
    if (m.folder) continue;
    const from = vscode.Uri.parse(m.from).fsPath;
    const toPath = vscode.Uri.parse(m.to).fsPath;
    const toName = basename(toPath);
    const sites = await importSites(root, from);
    if (!sites.length) continue;
    // A language renames a file within its folder: the server writes the quoted paths to
    // one that moves to a renamed folder, and an import written another way is named.
    if (dirname(toPath) !== dirname(from)) {
      const other = sites.filter((s) => !s.quoted);
      if (other.length) {
        left.push(`${relative(root, from)} (in ${[...new Set(other.map((s) => relative(root, s.uri.fsPath)))].join(", ")})`);
        renameLog(`imports of ${left.at(-1)}: not a quoted path, left`);
      }
      continue;
    }
    let done = false;
    for (const site of sites) {
      let found: vscode.WorkspaceEdit | undefined;
      // A quoted path names the file with its extension, which the language keeps; a module name, without.
      const newName = site.quoted ? toName : stemOf(toName);
      try {
        found = await vscode.commands.executeCommand<vscode.WorkspaceEdit>("vscode.executeDocumentRenameProvider", site.uri, site.position, newName);
      } catch (e) {
        renameLog(`imports of ${relative(root, from)} from ${relative(root, site.uri.fsPath)}:${site.position.line + 1}: ${e instanceof Error ? e.message : String(e)}`);
      }
      if (!found?.size) continue;
      renameLog(`imports of ${relative(root, from)}: ${[...found.entries()].map(([u, es]) => `${es.length} in ${relative(root, u.fsPath)}`).join(", ")}`);
      const metadata = { label: IMPORTS_LABEL, description: `${basename(from)} → ${toName}`, needsConfirmation: true };
      for (const [uri, edits] of found.entries()) for (const e of edits) built.add(uri, e.range, e.newText, metadata);
      done = true;
      break;
    }
    if (!done) {
      left.push(`${relative(root, from)} (in ${[...new Set(sites.map((s) => relative(root, s.uri.fsPath)))].join(", ")})`);
      renameLog(`imports of ${left.at(-1)}: the language did not rename them`);
    }
  }
  return left;
}

/** Removes the folders MOVES renamed once their files moved out, the deepest first; one that still holds a file stays. */
async function removeEmptied(root: string, moves: Move[]): Promise<void> {
  for (const m of moves) {
    if (!m.folder) continue;
    const path = vscode.Uri.parse(m.from).fsPath;
    try {
      await rmdir(path);
      renameLog(`removed the emptied folder ${relative(root, path)}`);
    } catch {
      renameLog(`kept ${relative(root, path)}: it still holds files git does not list`);
    }
  }
}


/** A place in the code that imports a file: in a quoted relative path, or a module name on an import line. */
interface ImportSite {
  uri: vscode.Uri;
  position: vscode.Position;
  quoted: boolean;
}

/**
 * The places in the project's code that import the file at PATH: a quoted path
 * relative to the importing file that leads to it, with or without its extension
 * (`"./hoverCard"`, `'../core/hoverCard.ts'`), at its name; else the file's name
 * as a word on a line that imports (`from core.hover_card import X`), in a file
 * of its own kind. Quoted ones first. Markdown and ADRs are not code.
 */
async function importSites(root: string, path: string): Promise<ImportSite[]> {
  const name = stemOf(basename(path));
  const listed = await new Promise<string>((resolve) =>
    execFile("git", ["-C", root, "grep", "-n", "-I", "-F", "--untracked", "-z", "-w", "-e", name, "--", ".", ":!*.md", ":!*.markdown"], { timeout: 30_000, maxBuffer: 64 << 20 }, (err, out) =>
      resolve(err ? "" : out),
    ),
  );
  const lines = new Map<string, number[]>();
  for (const row of listed.split("\n")) {
    const [file, line] = row.split("\0");
    if (!file || !line || isDecisionFile(file)) continue;
    const at = join(root, file);
    if (at === path) continue;
    lines.set(at, [...(lines.get(at) ?? []), Number(line) - 1]);
  }
  const quoted: ImportSite[] = [];
  const named: ImportSite[] = [];
  const word = new RegExp(`(?<![\\p{L}\\p{N}_$])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}_$])`, "u");
  const leads = (spec: string, from: string) => {
    if (!spec.startsWith(".")) return false;
    const to = join(dirname(from), spec);
    return to === path || stemOf(to) === stemOf(path) || to === stemOf(path);
  };
  for (const [file, numbers] of lines) {
    let document: vscode.TextDocument;
    try {
      document = await vscode.workspace.openTextDocument(file);
    } catch {
      continue;
    }
    for (const n of numbers) {
      if (n >= document.lineCount) continue;
      const text = document.lineAt(n).text;
      let found = false;
      for (const m of text.matchAll(/(["'`])([^"'`]+)\1/g)) {
        if (!leads(m[2], file)) continue;
        quoted.push({ uri: document.uri, position: new vscode.Position(n, m.index + 1 + m[2].lastIndexOf("/") + 1), quoted: true });
        found = true;
      }
      // A module name is looked for only in files of the moved file's own kind: elsewhere it is a word.
      const w = !found && extname(file) === extname(path) && /\b(import|from|require|use|include|mod)\b/.test(text) ? word.exec(text) : null;
      if (w) named.push({ uri: document.uri, position: new vscode.Position(n, w.index), quoted: false });
    }
  }
  return [...quoted, ...named];
}

/** Rename… on a settled term's card: asks for the new term, then renames it as F2 does. */
export async function askRenameTerm(folder: string, id: number, term?: string): Promise<void> {
  const client = running;
  if (!client) return;
  const current = term ?? (await client.sendRequest<TermAnswer>("hitm/term", { folder, id, references: false })).entry?.term;
  if (!current) return;
  const to = await vscode.window.showInputBox({
    title: `Rename T${id}`,
    value: current,
    prompt: `The new term for "${current}", written in its docs, comments, diagrams and code names; "${current}" becomes a retired word`,
  });
  if (to?.trim() && to.trim() !== current) await renameTerm(folder, id, to);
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

/** The command an ADR's lens runs: Find references at a place, given as plain values. */
const FIND_REFERENCES = "hitm.findReferencesAt";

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

/**
 * ADR 20261221-084954: Go to definition (P40) for an ADR, a document item or a ticket
 * the panel shows, as F12 on it in a document would: the item's line, or the ticket's
 * record; with REFERENCES, also every place it is cited, in files and in
 * conversations, shown in the peek at the definition, as Shift+F12 would.
 */
export async function showRef(folder: string, kind: "document" | "ticket", key: string, references: boolean): Promise<void> {
  const client = running;
  if (!client) return;
  const answer = await client.sendRequest<{ definition: Location | null; references: Location[] }>("hitm/ref", { folder, kind, key, references });
  const places = answer.references.map((l) => client.protocol2CodeConverter.asLocation(l));
  // A ticket without a record has no definition: the peek opens at its first place in a file.
  const anchor = (answer.definition && client.protocol2CodeConverter.asLocation(answer.definition)) ?? (references ? places.find((l) => l.uri.scheme === "file") : undefined);
  if (!anchor) {
    const what = kind === "ticket" ? `${key} has no record yet: fetch it first` : `${key} is not defined in this project's documents`;
    void vscode.window.showInformationMessage(references && places.length ? `${what}, to see where conversations cite it.` : `${what}.`);
    return;
  }
  await vscode.window.showTextDocument(anchor.uri, { viewColumn: vscode.ViewColumn.One, selection: anchor.range });
  if (references) await vscode.commands.executeCommand("editor.action.showReferences", anchor.uri, anchor.range.start, places);
}

/** The session and message a line of a transcript's view is in (P40), which opening the view shows in the panel instead. */
export async function transcriptMessage(uri: vscode.Uri, line: number): Promise<{ session: string; message: string } | undefined> {
  if (!running) return undefined;
  return (await running.sendRequest<{ session: string; message: string } | null>("hitm/transcriptMessage", { uri: uri.toString(), line })) ?? undefined;
}

/** What the open file at URI holds, for the Lists sidebar (P96); undefined before the server has it. */
/**
 * The origin of what is under the editor's cursor (P41): a term's, an ADR's, or a
 * ticket's first citation, from the terms server; undefined when it has none.
 */
export async function originAtCursor(): Promise<Origin | undefined> {
  const editor = vscode.window.activeTextEditor;
  if (!editor || !running) return undefined;
  const at = editor.selection.active;
  const where = { uri: editor.document.uri.toString(), line: at.line, character: at.character };
  const card = await running.sendRequest<CardAt | null>("hitm/cardAt", where);
  if (card) return card.entry.origin;
  const { at: ref } = await running.sendRequest<{ at: RefAt | null }>("hitm/refAt", where);
  if (ref?.kind === "document") return ref.item.decision?.origin;
  if (ref?.kind === "ticket") return ref.card?.origin;
  return undefined;
}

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
 * F12 in any file: a ticket under the cursor opens its record (P40), and one the
 * panel keeps no record of opens in the browser, as the panel's click opens it;
 * anything else goes to its definition as F12 always does. A definition provider
 * cannot open a browser: VS Code also asks it while Cmd hovers, which would open
 * the page on a hover.
 */
async function goToDefinition(): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (editor && running) {
    const at = editor.selection.active;
    const { at: ref } = await running.sendRequest<{ at: RefAt | null }>("hitm/refAt", { uri: editor.document.uri.toString(), line: at.line, character: at.character });
    if (ref?.kind === "ticket" && !ref.card && ref.url) {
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
    // ADR 20261208-160151: the server stays editor-neutral; renaming a term (P28) needs this client, which says it has it.
    // ADR 20261221-084952: it shows transcripts' views, so places in conversations are listed;
    // ADR 20261221-084953: an ADR's lens runs FIND_REFERENCES.
    initializationOptions: { renamesTerms: true, transcriptViews: true, referencesCommand: FIND_REFERENCES },
    middleware: {
      // F2 on a term: this client renames it everywhere itself, its code names too,
      // through one Refactor Preview (P28); VS Code is left nothing to apply.
      async provideRenameEdits(document, position, newName, token, next) {
        const target = running && (await running.sendRequest<RenameTarget | null>("hitm/renameTarget", { uri: document.uri.toString(), line: position.line, character: position.character }));
        if (!target) return next(document, position, newName, token);
        await renameTerm(target.folder, target.id, newName);
        return new vscode.WorkspaceEdit();
      },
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
    vscode.commands.registerCommand(FIND_REFERENCES, (uri: string, line: number, character: number) =>
      vscode.commands.executeCommand("editor.action.findReferences", vscode.Uri.parse(uri), new vscode.Position(line, character)),
    ),
    // ADR 20261221-084952: a place in a conversation shows in the peek as a read-only view of its transcript.
    vscode.workspace.registerTextDocumentContentProvider(TRANSCRIPT_SCHEME, {
      provideTextDocumentContent: async (uri) => (running && (await running.sendRequest<string | null>("hitm/transcriptView", { uri: uri.toString() }))) ?? "This transcript is gone: Claude Code no longer keeps it.",
    }),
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
    vscode.commands.registerCommand(HOVER_COMMANDS.showRef, (folder: string, kind: "document" | "ticket", key: string, references: boolean) => showRef(folder, kind, key, references)),
    vscode.commands.registerCommand(HOVER_COMMANDS.openCodeName, (path: string, line: number, character: number) => openCodeName(path, line, character)),
    vscode.commands.registerCommand(RENAME_NAME, (uri: vscode.Uri, name: string, to: string) => renameName(uri, name, to)),
    vscode.commands.registerCommand(HOVER_COMMANDS.settle, (folder: string, id: number, rec: string, others: string[]) => settleTerm(folder, id, rec, others)),
    vscode.commands.registerCommand(HOVER_COMMANDS.rename, (folder: string, id: number, term: string) => askRenameTerm(folder, id, term)),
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
