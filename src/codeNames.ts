// The names declared in the code that hold a term's words (P93), from the language
// servers' workspace symbols: VS Code's client asks each for a term's words and
// keeps the declarations whose names hold one, read as words as in a comment
// (src/core/codeNames.ts). Only this client can ask, and a server's answer depends
// on what it has loaded, so they are listed on the card and in find references,
// never counted with the places `terms where` gives.
//
// A hover cannot be drawn again once shown, so it waits a moment for them and
// shows what came in time; the answer is kept for each term until a file changes
// on disk, in the editor or outside it (Claude, git, a build), so the next hover
// has it.

import { execFile } from "node:child_process";
import { extname, isAbsolute, join, relative, sep } from "node:path";
import * as vscode from "vscode";
import { codeNameHit, nameRules, symbolQueries, type CodeName } from "./core/codeNames.ts";
import { isRetired, rules } from "./core/termMatch.ts";
import type { TermEntry } from "./core/types.ts";

/** How long a hover waits for the language servers before it shows the card without them. */
export const HOVER_BUDGET_MS = 400;

/** Each term's code names, by project and words, until a file changes. */
const cache = new Map<string, Promise<CodeName[]>>();
/** Each project's own files, as git lists them, until a file changes. */
const owned = new Map<string, Promise<Set<string> | undefined>>();

/** Forgets every answer: a file changed, so the names may have too. */
function forget(): void {
  cache.clear();
  owned.clear();
}

export function registerCodeNames(context: vscode.ExtensionContext): void {
  // Changes on disk, not the editor's own events alone, which miss what Claude or git writes.
  const files = vscode.workspace.createFileSystemWatcher("**/*");
  context.subscriptions.push(files, files.onDidChange(forget), files.onDidCreate(forget), files.onDidDelete(forget));
}

/** The code names that hold ENTRY's words in the project at ROOT, as the language servers list them. */
export function codeNames(root: string, entry: TermEntry): Promise<CodeName[]> {
  const key = [root, entry.id, entry.status, entry.term, ...entry.words].join("\0");
  let found = cache.get(key);
  if (!found) {
    found = lookUp(root, entry).catch(() => []);
    cache.set(key, found);
  }
  return found;
}

/** File kinds that are never code, not opened to wake a language. */
const NOT_CODE = new Set([".md", ".markdown", ".txt", ".json", ".lock", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico", ".pdf", ".zip", ".gz", ".woff", ".woff2", ".ttf", ".mp4", ".wasm"]);

/**
 * Starts the language servers of the project at ROOT that are not running, so a
 * rename finds every code name (P28): a language's extension starts only once one
 * of its files is open, and a tab restored behind another is not. Opens one of the
 * project's own files of each kind, without showing it, then activates the
 * extensions that wait for those languages; the answers kept so far are forgotten.
 * Returns the extensions it started.
 */
export async function wakeLanguages(root: string): Promise<string[]> {
  const own = await ownFiles(root);
  if (!own) return [];
  const byKind = new Map<string, string>();
  for (const path of own) {
    const kind = extname(path).toLowerCase();
    if (kind && !NOT_CODE.has(kind) && !byKind.has(kind)) byKind.set(kind, path);
  }
  const languages = new Set<string>();
  for (const path of [...byKind.values()].slice(0, 30)) {
    try {
      languages.add((await vscode.workspace.openTextDocument(vscode.Uri.file(join(root, path)))).languageId);
    } catch {
      // Not text, or gone.
    }
  }
  languages.delete("plaintext");
  const waiting = vscode.extensions.all.filter((x) => {
    const events: unknown = x.packageJSON?.activationEvents;
    return !x.isActive && Array.isArray(events) && events.some((e) => typeof e === "string" && languages.has(e.replace(/^onLanguage:/, "")) && e.startsWith("onLanguage:"));
  });
  const started = Promise.allSettled(waiting.map((x) => Promise.resolve(x.activate())));
  await Promise.race([started, new Promise((r) => setTimeout(r, 15_000))]);
  // An extension may register its providers a moment after it starts.
  if (waiting.length) await new Promise((r) => setTimeout(r, 1000));
  forget();
  return waiting.map((x) => x.id);
}

/** The code names, if the language servers give them within MS; undefined when they do not. */
export function codeNamesWithin(root: string, entry: TermEntry, ms: number): Promise<CodeName[] | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), ms);
  });
  return Promise.race([codeNames(root, entry), late]).finally(() => clearTimeout(timer));
}

async function lookUp(root: string, entry: TermEntry): Promise<CodeName[]> {
  const named = nameRules(rules([entry]));
  const answers = await Promise.all(
    symbolQueries(entry.words).map((query) =>
      Promise.resolve(vscode.commands.executeCommand<vscode.SymbolInformation[] | undefined>("vscode.executeWorkspaceSymbolProvider", query)).then(
        (found) => found ?? [],
        () => [],
      ),
    ),
  );
  const seen = new Set<string>();
  const kept: CodeName[] = [];
  for (const symbol of answers.flat()) {
    const at = symbol.location?.range?.start;
    if (!at || symbol.location.uri.scheme !== "file") continue;
    const path = symbol.location.uri.fsPath;
    if (!within(root, path)) continue;
    const hit = codeNameHit(named, symbol.name);
    if (!hit) continue;
    const id = `${path}\0${at.line}\0${at.character}\0${symbol.name}`;
    if (seen.has(id)) continue;
    seen.add(id);
    kept.push({ name: symbol.name, word: hit.word, kind: vscode.SymbolKind[symbol.kind] ?? "", path, line: at.line, character: at.character });
  }
  const own = await ownFiles(root);
  const mine = own ? kept.filter((n) => own.has(relative(root, n.path).split(sep).join("/"))) : kept;
  // Names with a retired word first, which a rename of the term would change; then by place.
  const retired = (n: CodeName) => (isRetired(entry, n.word) ? 0 : 1);
  return mine.sort((a, b) => retired(a) - retired(b) || a.path.localeCompare(b.path) || a.line - b.line || a.character - b.character);
}

function within(root: string, path: string): boolean {
  const rel = relative(root, path);
  return !!rel && !rel.startsWith("..") && !isAbsolute(rel);
}

/**
 * The project's own files, as the index takes them (places index): those git lists,
 * tracked or not ignored, less those its attributes call vendored or generated.
 * Undefined outside git, where every file below the project counts.
 */
function ownFiles(root: string): Promise<Set<string> | undefined> {
  let found = owned.get(root);
  if (!found) owned.set(root, (found = listOwnFiles(root)));
  return found;
}

function git(root: string, args: string[], input?: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    const child = execFile("git", ["-C", root, ...args], { maxBuffer: 256 * 1024 * 1024, timeout: 30_000 }, (err, out) => resolve(err ? undefined : out));
    if (input !== undefined) child.stdin?.end(input);
  });
}

async function listOwnFiles(root: string): Promise<Set<string> | undefined> {
  const listed = await git(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]);
  if (listed === undefined) return undefined;
  const files = listed.split("\0").filter(Boolean);
  const own = new Set(files);
  const attrs = await git(root, ["check-attr", "-z", "--stdin", "linguist-vendored", "linguist-generated"], files.join("\0") + "\0");
  const f = attrs?.split("\0") ?? [];
  for (let i = 0; i + 2 < f.length; i += 3) if (f[i + 2] === "set" || f[i + 2] === "true") own.delete(f[i]);
  return own;
}

/**
 * Where each name is in its file, for find references: the name itself within the
 * declaration the server gives, which may start at its keyword (`export function`).
 */
export async function nameLocations(names: CodeName[]): Promise<vscode.Location[]> {
  const out: vscode.Location[] = [];
  for (const n of names) {
    const uri = vscode.Uri.file(n.path);
    const start = new vscode.Position(n.line, n.character);
    let range = new vscode.Range(start, start);
    try {
      const doc = await vscode.workspace.openTextDocument(uri);
      const from = doc.offsetAt(start);
      const last = n.name.split(/[^\p{L}\p{N}_$]+/u).filter(Boolean).pop() ?? n.name;
      const at = doc.getText().indexOf(last, from);
      // Within the declaration's first lines, else the place the server gave.
      if (at >= 0 && doc.positionAt(at).line - n.line <= 3) range = new vscode.Range(doc.positionAt(at), doc.positionAt(at + last.length));
    } catch {
      // The place the server gave, then.
    }
    out.push(new vscode.Location(uri, range));
  }
  return out;
}

