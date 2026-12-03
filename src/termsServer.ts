// The terms language server (P26): hover cards, go to definition and find
// references for the term list's words in Markdown prose, diagnostics on
// retired words with quick fixes (P27), and hints on near matches (P80). Kept free of VS Code,
// talking LSP over stdio, so another editor (Zed) can run it as it is:
// `node dist/termsServer.cjs --stdio`.
//
// Each document belongs to the project `terms path` names for its folder. The
// server reads that project's term list and the `terms` tool's index, and follows
// both as they change. Words are matched as the tool matches them
// (src/core/termMatch.ts); the index says which files to read for references.

import { execFile } from "node:child_process";
import { existsSync, readFile, unwatchFile, watchFile } from "node:fs";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  type CodeAction,
  CodeActionKind,
  createConnection,
  type Diagnostic,
  DiagnosticSeverity,
  type Hover,
  type Location,
  MarkupKind,
  ProposedFeatures,
  TextDocuments,
  TextDocumentSyncKind,
  TextEdit,
} from "vscode-languageserver/node";
import { TextDocument } from "vscode-languageserver-textdocument";
import { binary } from "./core/commands.ts";
import { canRetire, findNear, inflectedUses, type NearHit, nearHints, nearMessage, nearReplacement, nearRules, retireTitle, wordToRetire } from "./core/nearMatch.ts";
import { localTermsPath, parseTerms } from "./core/snapshot.ts";
import { indexPath } from "./core/termIndex.ts";
import {
  charColumn,
  entryInGlossary,
  entryInList,
  glossaryPath,
  hitAt,
  hoverMarkdown,
  indexedFiles,
  isRetired,
  oneLine,
  replacement,
  retiredHits,
  retiredMessage,
  rules,
  scan,
  semanticTokens,
  splitLines,
  TOKEN_TYPES,
  type Place,
  type Scan,
  type TermHit,
} from "./core/termMatch.ts";
import type { TermEntry } from "./core/types.ts";

const connection = createConnection(ProposedFeatures.all);
const documents = new TextDocuments(TextDocument);
const log = (line: string) => connection.console.log(line);

function readText(path: string): Promise<string | undefined> {
  return new Promise((resolve) => readFile(path, "utf8", (err, text) => resolve(err ? undefined : text)));
}

function readJson(path: string): Promise<unknown> {
  return readText(path).then((text) => {
    try {
      return text === undefined ? undefined : JSON.parse(text);
    } catch {
      return undefined;
    }
  });
}

/** Runs `terms` with ARGS in CWD, writing INPUT to its stdin when given. */
function run(args: string[], cwd: string, timeout: number, input?: string): Promise<{ out: string; error: string }> {
  return new Promise((resolve) => {
    const child = execFile(binary("terms"), args, { cwd, timeout, maxBuffer: 4 << 20 }, (err, stdout, stderr) => {
      resolve({ out: stdout.trim(), error: err ? stderr.trim() || err.message : "" });
    });
    child.stdin?.end(input ?? "");
  });
}

/** One project's term list and index, read again when either changes. */
class Project {
  readonly root: string;
  readonly termsPath: string;
  entries: TermEntry[] = [];
  ruleList: ReturnType<typeof rules> = [];
  nearList: ReturnType<typeof nearRules> = [];
  index = "";
  /** Bumped on every reload, so cached hits made with older words are dropped. */
  version = 0;
  private readonly paths: string[];
  private readonly reload = () => void this.load();

  constructor(termsPath: string) {
    this.termsPath = termsPath;
    // The list lives at <project>/.claude/terms.json.
    this.root = dirname(dirname(termsPath));
    this.paths = [termsPath, localTermsPath(termsPath), indexPath(termsPath)];
    for (const path of this.paths) watchFile(path, { interval: 1000 }, this.reload);
  }

  async load(): Promise<void> {
    const [list, local, index] = await Promise.all([
      readJson(this.termsPath),
      readJson(localTermsPath(this.termsPath)),
      readText(indexPath(this.termsPath)),
    ]);
    this.entries = parseTerms(list, local);
    this.ruleList = rules(this.entries);
    this.nearList = nearRules(this.ruleList);
    this.index = index ?? "";
    // The words changed, so the open documents are coloured again; not on the first read.
    if (this.version++ && canRefreshTokens) void connection.languages.semanticTokens.refresh();
    for (const doc of documents.all()) {
      if (doc.uri.startsWith("file:") && this.contains(fileURLToPath(doc.uri))) void publish(doc);
    }
  }

  dispose(): void {
    for (const path of this.paths) unwatchFile(path, this.reload);
  }

  contains(path: string): boolean {
    const rel = relative(this.root, path);
    return !!rel && !rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel);
  }

  /** A document's path in the project with `/` separators, as "not this idea here" marks name it; undefined outside. */
  pathOf(uri: string): string | undefined {
    if (!uri.startsWith("file:")) return undefined;
    const path = fileURLToPath(uri);
    return this.contains(path) ? relative(this.root, path).split(sep).join("/") : undefined;
  }

  /** Brings the index up to date, as `terms where` does before it answers. */
  async refreshIndex(): Promise<void> {
    const { error } = await run(["index"], this.root, 60_000);
    if (error) log(`terms index failed in ${this.root}: ${error}`);
    this.index = (await readText(indexPath(this.termsPath))) ?? this.index;
  }
}

const projects = new Map<string, Promise<Project | undefined>>();
const byFolder = new Map<string, Promise<string | undefined>>();

/** The term list for a folder: `terms path` there, else the nearest `.claude/terms.json` above it. */
function termsPathFor(folder: string): Promise<string | undefined> {
  let found = byFolder.get(folder);
  if (!found) {
    found = run(["path"], folder, 5000).then(({ out, error }) => {
      if (!error && out) return out;
      for (let dir = folder; ; dir = dirname(dir)) {
        const candidate = join(dir, ".claude", "terms.json");
        if (existsSync(candidate)) return candidate;
        if (dirname(dir) === dir) return undefined;
      }
    });
    byFolder.set(folder, found);
  }
  return found;
}

async function projectFor(uri: string): Promise<Project | undefined> {
  if (!uri.startsWith("file:")) return undefined;
  return projectIn(dirname(fileURLToPath(uri)));
}

/** The project whose term list `terms path` names for FOLDER, read once and kept. */
async function projectIn(folder: string): Promise<Project | undefined> {
  const termsPath = await termsPathFor(folder);
  if (!termsPath) return undefined;
  let project = projects.get(termsPath);
  if (!project) {
    const created = new Project(termsPath);
    project = created.load().then(
      () => created,
      (e: unknown) => {
        log(`reading the term list ${termsPath} failed: ${String(e)}`);
        return undefined;
      },
    );
    projects.set(termsPath, project);
  }
  return project;
}

/** What one reading of a document finds, kept while neither the text nor the words change. */
interface Reading {
  key: string;
  /** Words with a card: exact matches, and inflections of terms and open entries' words (P82). */
  hits: TermHit[];
  /** Near matches worth a hint (P80). */
  hints: NearHit[];
  /** Inflections of retired words: hints, but places of their entry all the same. */
  retiredInflections: NearHit[];
}

const cache = new Map<string, Reading>();

const byPlace = (a: TermHit, b: TermHit) => a.line - b.line || a.start - b.start;

function read(project: Project, uri: string, text: string, version: string | number): Reading {
  const key = `${project.termsPath}:${project.version}:${version}`;
  const had = cache.get(uri);
  if (had?.key === key) return had;
  const path = project.pathOf(uri);
  const found: Scan = scan(project.ruleList, text, path);
  const near = findNear(project.nearList, found, path);
  const hints = nearHints(near);
  const reading: Reading = {
    key,
    hits: [...found.hits, ...inflectedUses(near)].sort(byPlace),
    hints,
    retiredInflections: hints.filter((h) => h.kind === "inflection"),
  };
  cache.set(uri, reading);
  return reading;
}

function hitsIn(project: Project, uri: string, text: string, version: string | number): TermHit[] {
  return read(project, uri, text, version).hits;
}

function hintsIn(project: Project, uri: string, text: string, version: string | number): NearHit[] {
  return read(project, uri, text, version).hints;
}

/** A file's text: the open document's, unsaved edits included, else what is on disk. */
async function textOf(path: string): Promise<{ uri: string; text: string; version: string | number } | undefined> {
  const uri = pathToFileURL(path).href;
  const open = documents.get(uri);
  if (open) return { uri, text: open.getText(), version: open.version };
  const text = await readText(path);
  return text === undefined ? undefined : { uri, text, version: `disk:${text.length}:${hash(text)}` };
}

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) | 0;
  return h;
}

async function hitUnder(uri: string, line: number, character: number): Promise<{ project: Project; hit: TermHit } | undefined> {
  const doc = documents.get(uri);
  const project = doc && (await projectFor(uri));
  if (!doc || !project) return undefined;
  const hit = hitAt(hitsIn(project, uri, doc.getText(), doc.version), line, character);
  return hit && { project, hit };
}

/**
 * The entry a position names, for go to definition and find references: a word
 * with a card, or else a near match, whose hint says which entry it looks like.
 * The hover card stays the word's own: a near match has its hint.
 */
async function entryUnder(uri: string, line: number, character: number): Promise<{ project: Project; entry: TermEntry } | undefined> {
  const found = await hitUnder(uri, line, character);
  if (found) return { project: found.project, entry: found.hit.entry };
  const doc = documents.get(uri);
  const project = doc && (await projectFor(uri));
  const hint = doc && project && hitAt(hintsIn(project, uri, doc.getText(), doc.version), line, character);
  return hint && project ? { project, entry: hint.entry } : undefined;
}

const range = (p: Place) => ({ start: { line: p.line, character: p.start }, end: { line: p.line, character: p.end } });

const location = (uri: string, p: Place): Location => ({ uri, range: range(p) });

/** What the diagnostics are marked with, so the code actions know their own. */
const SOURCE = "terms";
/** Diagnostic codes: an exact retired word, or a near match (a hint). */
const RETIRED = "retired";
const NEAR = "near";
/** The server's command for "not this idea here": `terms rm N @ path:line:col [-w TEXT]`. */
const NOT_HERE = "hitm.terms.notHere";
/** The server's command for "retire it too": `terms alias N -w WORD @ path:line`. */
const RETIRE_TOO = "hitm.terms.retireToo";

/**
 * Flags each retired word in an open document of a project, and hints at near
 * matches with the faint Hint level, which the Problems panel leaves out; other
 * documents get none.
 */
async function publish(doc: TextDocument): Promise<void> {
  const project = await projectFor(doc.uri);
  const diagnostics: Diagnostic[] = [];
  if (project) {
    const text = doc.getText();
    for (const h of retiredHits(hitsIn(project, doc.uri, text, doc.version))) {
      diagnostics.push({ range: range(h), severity: DiagnosticSeverity.Warning, source: SOURCE, code: RETIRED, message: retiredMessage(h) });
    }
    for (const h of hintsIn(project, doc.uri, text, doc.version)) {
      // What a near match's card needs, so an editor can draw one (VS Code's client does).
      const data: NearData = { entry: cardEntry(h.entry), word: h.word, matched: h.matched, kind: h.kind };
      diagnostics.push({ range: range(h), severity: DiagnosticSeverity.Hint, source: SOURCE, code: NEAR, message: nearMessage(h), data });
    }
  }
  void connection.sendDiagnostics({ uri: doc.uri, version: doc.version, diagnostics });
}

/** Where an entry is defined: its section in the glossary once a glossary sync has run, else its entry in the term list. */
async function definition(project: Project, entry: TermEntry): Promise<Location | undefined> {
  const glossary = glossaryPath(project.index);
  if (glossary) {
    const file = await textOf(join(project.root, glossary));
    const place = file && entryInGlossary(file.text, hitsIn(project, file.uri, file.text, file.version), entry);
    if (file && place) return location(file.uri, place);
  }
  const list = await readText(project.termsPath);
  const place = list === undefined ? undefined : entryInList(list, entry);
  return place && location(pathToFileURL(project.termsPath).href, place);
}

/** Whether the editor can be asked to colour its documents again; VS Code can. */
let canRefreshTokens = false;

connection.onInitialize(({ capabilities }) => {
  canRefreshTokens = !!capabilities.workspace?.semanticTokens?.refreshSupport;
  return {
    capabilities: {
      textDocumentSync: TextDocumentSyncKind.Incremental,
      hoverProvider: true,
      definitionProvider: true,
      referencesProvider: true,
      semanticTokensProvider: { legend: { tokenTypes: [...TOKEN_TYPES], tokenModifiers: [] }, full: true },
      codeActionProvider: { codeActionKinds: [CodeActionKind.QuickFix] },
      executeCommandProvider: { commands: [NOT_HERE, RETIRE_TOO] },
    },
  };
});

/** Colours every word with a card: a settled term, a retired word, an open entry's word, each its own type. */
connection.languages.semanticTokens.on(async ({ textDocument }) => {
  const doc = documents.get(textDocument.uri);
  const project = doc && (await projectFor(textDocument.uri));
  if (!doc || !project) return { data: [] };
  return { data: semanticTokens(hitsIn(project, doc.uri, doc.getText(), doc.version)) };
});

connection.onHover(async ({ textDocument, position }): Promise<Hover | null> => {
  const found = await hitUnder(textDocument.uri, position.line, position.character);
  if (!found) return null;
  const { project, hit } = found;
  const files = indexedFiles(project.index, hit.entry.words);
  const places = [...files.values()].reduce((a, b) => a + b, 0);
  return {
    contents: { kind: MarkupKind.Markdown, value: hoverMarkdown(hit, { places, files: files.size }) },
    range: { start: { line: hit.line, character: hit.start }, end: { line: hit.line, character: hit.end } },
  };
});

connection.onDefinition(async ({ textDocument, position }) => {
  const found = await entryUnder(textDocument.uri, position.line, position.character);
  return found ? ((await definition(found.project, found.entry)) ?? null) : null;
});

connection.onReferences(async ({ textDocument, position, context }) => {
  const found = await entryUnder(textDocument.uri, position.line, position.character);
  return found ? references(found.project, found.entry, context.includeDeclaration) : null;
});

/**
 * Every place in the project's Markdown where ENTRY's words appear, inflected too,
 * as `terms where` lists them; its definition first when asked, unless it is one.
 */
async function references(project: Project, entry: TermEntry, withDefinition: boolean): Promise<Location[]> {
  await project.refreshIndex();
  // The files the index found the entry's words in, and every open Markdown file of
  // the project, since an unsaved edit may have added or removed some.
  const paths = new Set([...indexedFiles(project.index, entry.words).keys()].map((p) => join(project.root, p)));
  for (const doc of documents.all()) {
    if (!doc.uri.startsWith("file:")) continue;
    const path = fileURLToPath(doc.uri);
    if (project.contains(path)) paths.add(path);
  }
  // Every place the index counts: inflections of retired words too, as `terms where` lists them.
  const out: Location[] = [];
  for (const path of [...paths].sort()) {
    const file = await textOf(path);
    if (!file) continue;
    const { hits, retiredInflections } = read(project, file.uri, file.text, file.version);
    for (const h of [...hits, ...retiredInflections].sort(byPlace)) {
      if (h.entry.id === entry.id) out.push(location(file.uri, h));
    }
  }
  if (withDefinition) {
    const def = await definition(project, entry);
    if (def && !out.some((l) => l.uri === def.uri && l.range.start.line === def.range.start.line && l.range.start.character === def.range.start.character)) {
      out.unshift(def);
    }
  }
  return out;
}

/** An entry as a card shows it, without its marks. */
function cardEntry(e: TermEntry): TermEntry {
  return { id: e.id, status: e.status, idea: e.idea, rec: e.rec, term: e.term, words: e.words };
}

/** What a near-match hint carries for its card. */
interface NearData {
  entry: TermEntry;
  word: string;
  matched: string;
  kind: NearHit["kind"];
}

/**
 * What VS Code's client draws a word's hover card from, as the panel draws it:
 * the entry, the word and the text matched, and how far its words reach. The
 * standard hover stays Markdown, for every editor.
 */
connection.onRequest("hitm/cardAt", async ({ uri, line, character }: { uri: string; line: number; character: number }) => {
  const found = await hitUnder(uri, line, character);
  if (!found) return null;
  const { project, hit } = found;
  const files = indexedFiles(project.index, hit.entry.words);
  const places = [...files.values()].reduce((a, b) => a + b, 0);
  return { entry: cardEntry(hit.entry), word: hit.word, matched: hit.matched, spread: { places, files: files.size } };
});

/** What the panel asks of a term it shows (P84): the entry by its number in the project of FOLDER. */
interface TermRequest {
  folder: string;
  id: number;
  references: boolean;
}

/**
 * Go to definition and find references for a term in the conversation panel,
 * which is not a document: the same answers F12 and Shift+F12 give on its words
 * in a document.
 */
connection.onRequest("hitm/term", async ({ folder, id, references: all }: TermRequest) => {
  const project = await projectIn(folder);
  const entry = project?.entries.find((e) => e.id === id);
  if (!project || !entry) return { definition: null, references: [] };
  return { definition: (await definition(project, entry)) ?? null, references: all ? await references(project, entry, true) : [] };
});

/** Quick fixes on a retired word: replace it with the term, or mark it "not this idea here"; and on a near match (P80). */
connection.onCodeAction(async ({ textDocument, context }) => {
  const own = context.diagnostics.filter((d) => d.source === SOURCE);
  const doc = documents.get(textDocument.uri);
  const project = own.length && doc ? await projectFor(textDocument.uri) : undefined;
  if (!doc || !project) return [];
  const text = doc.getText();
  const lines = splitLines(text);
  const hits = hitsIn(project, doc.uri, text, doc.version);
  const path = project.pathOf(doc.uri);
  const actions: CodeAction[] = [];
  for (const d of own) {
    if (d.code === NEAR) {
      const hint = hitAt(hintsIn(project, doc.uri, text, doc.version), d.range.start.line, d.range.start.character);
      if (hint) actions.push(...nearActions(doc, hint, d, lines, path));
      continue;
    }
    const hit = hitAt(hits, d.range.start.line, d.range.start.character);
    if (!hit || !isRetired(hit.entry, hit.word)) continue;
    const term = replacement(hit.matched, hit.entry.term);
    actions.push({
      title: `Replace with "${term}"`,
      kind: CodeActionKind.QuickFix,
      diagnostics: [d],
      isPreferred: true,
      edit: { changes: { [doc.uri]: [TextEdit.replace(range(hit), term)] } },
    });
    if (path === undefined) continue;
    const title = `Not this idea here: "${hit.matched.replace(/\s+/g, " ")}" means something else in this place`;
    actions.push({
      title,
      kind: CodeActionKind.QuickFix,
      diagnostics: [d],
      command: { title, command: NOT_HERE, arguments: [doc.uri, hit.entry.id, hit.line + 1, charColumn(lines[hit.line], hit.start)] },
    });
  }
  return actions;
});

/**
 * Quick fixes on a near match: replace it (with the term for a retired word, else
 * with the word spelt right); retire an inflection of a retired word too, so the
 * next match is exact; or mark the text "not this idea here".
 */
function nearActions(doc: TextDocument, hit: NearHit, d: Diagnostic, lines: string[], path: string | undefined): CodeAction[] {
  const fix = nearReplacement(hit);
  const actions: CodeAction[] = [
    {
      title: `Replace with "${fix.reads}"`,
      kind: CodeActionKind.QuickFix,
      diagnostics: [d],
      isPreferred: true,
      edit: { changes: { [doc.uri]: [TextEdit.replace(range({ line: hit.line, start: fix.start, end: fix.end }), fix.text)] } },
    },
  ];
  const matched = oneLine(hit.matched);
  if (canRetire(hit) && doc.uri.startsWith("file:")) {
    const word = wordToRetire(hit.matched);
    const title = retireTitle(hit);
    actions.push({
      title,
      kind: CodeActionKind.QuickFix,
      diagnostics: [d],
      command: { title, command: RETIRE_TOO, arguments: [doc.uri, hit.entry.id, word, hit.line + 1] },
    });
  }
  if (path !== undefined) {
    const title = `Not this idea here: "${matched}" is not "${hit.word}" in this place`;
    actions.push({
      title,
      kind: CodeActionKind.QuickFix,
      diagnostics: [d],
      command: { title, command: NOT_HERE, arguments: [doc.uri, hit.entry.id, hit.line + 1, charColumn(lines[hit.line], hit.start), matched] },
    });
  }
  return actions;
}

/**
 * Runs the quick fixes that change the term list with the `terms` tool, then reads
 * the list again. "Not this idea here" marks a place, an entry's word or, given
 * the text, a near match; the tool reads the open document's text, unsaved edits
 * included, from stdin. "Retire it too" adds an inflection to its settled entry,
 * seen at that line, so it is a retired word like the one it inflects.
 */
connection.onExecuteCommand(async ({ command, arguments: args }) => {
  if (!args) return;
  if (command === NOT_HERE) {
    const [uri, id, line, column, near] = args as [string, number, number, number, string | undefined];
    const project = await projectFor(uri);
    const path = project?.pathOf(uri);
    if (!project || path === undefined) return;
    const text = documents.get(uri)?.getText();
    const where = `${path}:${line}:${column}`;
    const argv = ["rm", String(id), "@", where, ...(near ? ["-w", near] : []), ...(text === undefined ? [] : ["--text", "-"])];
    const { error } = await run(argv, project.root, 10_000, text);
    if (error) {
      void connection.window.showErrorMessage(`terms rm: ${error}`);
      return;
    }
    await project.load();
  } else if (command === RETIRE_TOO) {
    const [uri, id, word, line] = args as [string, number, string, number];
    const project = await projectFor(uri);
    if (!project) return;
    const { error } = await run(["alias", String(id), "-w", word, "@", `${fileURLToPath(uri)}:${line}`], project.root, 10_000);
    if (error) {
      void connection.window.showErrorMessage(`terms alias: ${error}`);
      return;
    }
    await project.load();
  }
});

documents.onDidChangeContent(({ document }) => void publish(document));

documents.onDidClose(({ document }) => {
  cache.delete(document.uri);
  void connection.sendDiagnostics({ uri: document.uri, diagnostics: [] });
});

connection.onShutdown(async () => {
  for (const project of projects.values()) (await project)?.dispose();
});

documents.listen(connection);
connection.listen();
