// The terms language server (P26): hover cards, go to definition and find
// references for the term list's words in Markdown prose. Kept free of VS Code,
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
  createConnection,
  type Hover,
  type Location,
  MarkupKind,
  ProposedFeatures,
  TextDocuments,
  TextDocumentSyncKind,
} from "vscode-languageserver/node";
import { TextDocument } from "vscode-languageserver-textdocument";
import { binary } from "./core/commands.ts";
import { localTermsPath, parseTerms } from "./core/snapshot.ts";
import { indexPath } from "./core/termIndex.ts";
import {
  entryInGlossary,
  entryInList,
  findWords,
  glossaryPath,
  hitAt,
  hoverMarkdown,
  indexedFiles,
  rules,
  semanticTokens,
  TOKEN_TYPES,
  type Place,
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

function run(args: string[], cwd: string, timeout: number): Promise<{ out: string; error: string }> {
  return new Promise((resolve) => {
    execFile(binary("terms"), args, { cwd, timeout, maxBuffer: 4 << 20 }, (err, stdout, stderr) => {
      resolve({ out: stdout.trim(), error: err ? stderr.trim() || err.message : "" });
    });
  });
}

/** One project's term list and index, read again when either changes. */
class Project {
  readonly root: string;
  readonly termsPath: string;
  entries: TermEntry[] = [];
  ruleList: ReturnType<typeof rules> = [];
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
    this.index = index ?? "";
    // The words changed, so the open documents are coloured again; not on the first read.
    if (this.version++ && canRefreshTokens) void connection.languages.semanticTokens.refresh();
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
  const termsPath = await termsPathFor(dirname(fileURLToPath(uri)));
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

/** Hits per document text, kept while neither the text nor the words change. */
const cache = new Map<string, { key: string; hits: TermHit[] }>();

function hitsIn(project: Project, uri: string, text: string, version: string | number): TermHit[] {
  const key = `${project.termsPath}:${project.version}:${version}`;
  const had = cache.get(uri);
  if (had?.key === key) return had.hits;
  const hits = findWords(project.ruleList, text, project.pathOf(uri));
  cache.set(uri, { key, hits });
  return hits;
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

const location = (uri: string, p: Place): Location => ({
  uri,
  range: { start: { line: p.line, character: p.start }, end: { line: p.line, character: p.end } },
});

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
  const found = await hitUnder(textDocument.uri, position.line, position.character);
  return found ? ((await definition(found.project, found.hit.entry)) ?? null) : null;
});

connection.onReferences(async ({ textDocument, position, context }) => {
  const found = await hitUnder(textDocument.uri, position.line, position.character);
  if (!found) return null;
  const { project, hit } = found;
  await project.refreshIndex();
  // The files the index found the entry's words in, and every open Markdown file of
  // the project, since an unsaved edit may have added or removed some.
  const paths = new Set([...indexedFiles(project.index, hit.entry.words).keys()].map((p) => join(project.root, p)));
  for (const doc of documents.all()) {
    if (!doc.uri.startsWith("file:")) continue;
    const path = fileURLToPath(doc.uri);
    if (project.contains(path)) paths.add(path);
  }
  const out: Location[] = [];
  for (const path of [...paths].sort()) {
    const file = await textOf(path);
    if (!file) continue;
    for (const h of hitsIn(project, file.uri, file.text, file.version)) {
      if (h.entry.id === hit.entry.id) out.push(location(file.uri, h));
    }
  }
  if (context.includeDeclaration) {
    const def = await definition(project, hit.entry);
    if (def && !out.some((l) => l.uri === def.uri && l.range.start.line === def.range.start.line && l.range.start.character === def.range.start.character)) {
      out.unshift(def);
    }
  }
  return out;
});

documents.onDidClose(({ document }) => cache.delete(document.uri));

connection.onShutdown(async () => {
  for (const project of projects.values()) (await project)?.dispose();
});

documents.listen(connection);
connection.listen();
