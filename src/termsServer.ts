// The terms language server (P26): hover cards, go to definition and find
// references for the term list's words in Markdown prose, diagnostics on
// retired words with quick fixes (P27), and hints on near matches (P80). Also
// hover cards and go to definition for the other references a Markdown file
// cites (P68): document references, tickets and issues, file paths. In code, the
// same references in its comments (P89), and a commit message read whole; in a
// language it does not know, only the decisions it cites, anywhere (P36): hover
// cards, go to definition, and their places for the client to colour. Term words
// in code comments too, code names split into their words (P29), coloured by the
// client from the same request. A code file's comments come from `terms comments`
// (src/core/commentReader.ts), so the server and the tool read the same ones (P91).
// Kept free of VS Code,
// talking LSP over stdio, so another editor (Zed) can run it as it is:
// `node dist/termsServer.cjs --stdio`.
//
// Each document belongs to the project `terms path` names for its folder. The
// server reads that project's term list and the `terms` tool's index, and follows
// both as they change. Words are matched as the tool matches them
// (src/core/termMatch.ts); the index says which files to read for references.

import { execFile } from "node:child_process";
import { existsSync, readFile, statSync, unwatchFile, watchFile } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  type CodeAction,
  CodeActionKind,
  createConnection,
  type Diagnostic,
  DiagnosticSeverity,
  type DocumentLink,
  type Hover,
  type Location,
  MarkupKind,
  type Range,
  ProposedFeatures,
  ResponseError,
  SemanticTokensRegistrationType,
  TextDocuments,
  TextDocumentSyncKind,
  TextEdit,
} from "vscode-languageserver/node";
import { TextDocument } from "vscode-languageserver-textdocument";
import { binary } from "./core/commands.ts";
import { findInNames, nameRules, renamed, type NameRules } from "./core/codeNames.ts";
import { type CodeComments, CommentReader } from "./core/commentReader.ts";
import { decisionKey, DocumentIndex } from "./core/documents.ts";
import { DocumentStore, watchMarkdown } from "./core/documentStore.ts";
import { FileResolver, scmInputFolder } from "./core/files.ts";
import { type RefAt, refMarkdown } from "./core/hoverCard.ts";
import { readIssueContext } from "./core/issueFetch.ts";
import { type IssueContext, isIssueKey, shortKey } from "./core/issues.ts";
import { citedDecisions, DocumentReferences, type FoundRef } from "./core/markup.ts";
import { fileItems, type FileItems } from "./core/fileItems.ts";
import { keyOfFile, parseRecord, recordFile, ticketCard, ticketLink, type TicketRecord } from "./core/tickets.ts";
import { canRetire, findNear, inflectedUses, type NearHit, nearHints, nearMessage, nearReplacement, nearRules, retireTitle, wordToRetire } from "./core/nearMatch.ts";
import { localTermsPath, parseTerms } from "./core/snapshot.ts";
import { indexPath } from "./core/termIndex.ts";
import {
  citedPlace,
  citedView,
  codeLensTitle,
  filePlaces,
  goneCitations,
  isMarkdownPath,
  messageAt,
  namesKey,
  parseViewUri,
  type PlacesIndex,
  readPlacesIndex,
  type TalkPlace,
  talkPlaces,
  type TranscriptView,
  utf16Column,
  viewPlace,
  viewUri,
} from "./core/indexPlaces.ts";
import { diagramEdits, fileMoves, importPathEdits, isDecisionFile, knownPaths, namesKeptFile, pathEdits, renameEdits, renameProblem, type FileMove, type RenameEdit, type Taken } from "./core/termRename.ts";
import {
  charColumn,
  entryInGlossary,
  entryInList,
  glossaryPath,
  hitAt,
  hoverMarkdown,
  indexedFiles,
  countAgainTitle,
  isRetired,
  markedHere,
  markPlace,
  notHereTitle,
  oneLine,
  replacement,
  retiredHits,
  retiredMessage,
  rules,
  scan,
  encodeTokens,
  splitLines,
  REF_TOKEN_TYPES,
  TOKEN_TYPES,
  tokenType,
  type Place,
  type Scan,
  type TermHit,
} from "./core/termMatch.ts";
import type { DocItem, MarkupSettings, TermEntry } from "./core/types.ts";

const connection = createConnection(ProposedFeatures.all);
const documents = new TextDocuments(TextDocument);
const log = (line: string) => connection.console.log(line);

/**
 * Whether a document is Markdown, whose prose gets the term list's words and every
 * reference; any other file gets the references in its comments (P89).
 */
const isProse = (doc: TextDocument) => doc.languageId === "markdown";
/** A commit message, in a file or in Source Control's box: read whole, as prose without the term list's words. */
const COMMIT_MESSAGES = new Set(["git-commit", "scminput"]);

/** The comments of code files, from `terms comments --serve`. */
const commentReader = new CommentReader(binary("places"), ["comments", "--serve"], log);
/** Each document's comments, kept for one version of it. */
const commentCache = new Map<string, { version: string | number; comments: Promise<string | undefined> }>();

/**
 * A code file's comments, as `terms` reads them (P91): Pygments' lexer for its
 * name, else for LANGUAGE, an editor's language id; undefined for a file that is
 * not code, or when `terms` cannot say. An open file whose name several lexers
 * claim, read differently, gets the language question (P94).
 */
function commentsOf(uri: string, text: string, version: string | number, language?: string): Promise<string | undefined> {
  const had = commentCache.get(uri);
  if (had?.version === version) return had.comments;
  const path = uri.startsWith("file:") ? fileURLToPath(uri) : uri;
  const comments = commentReader.read(path, text, language).then(async (found) => {
    await noteUndecided(uri, found);
    return found?.text;
  });
  commentCache.set(uri, { version, comments });
  return comments;
}

/** An open file whose language is undecided: the lexers that claim its name, the pattern asked about, and where `terms language` runs. */
interface Undecided {
  pattern: string;
  undecided: string[];
  cwd: string;
}

/** The open files whose language is undecided, by URI. */
const undecidedFiles = new Map<string, Undecided>();
/** The questions answered Not now, or shown as a notification, this session: `cwd NUL pattern`. */
const notNow = new Set<string>();
const notified = new Set<string>();
const questionKey = (u: Undecided) => `${u.cwd}\u0000${u.pattern}`;

/**
 * Keeps whether an open file's language is undecided, as its comments were last
 * read: when it newly is, its diagnostics show the question, and a notification
 * asks once a session; when an attribute decides it, the question goes.
 */
async function noteUndecided(uri: string, found: CodeComments | undefined): Promise<void> {
  const had = undecidedFiles.get(uri);
  if (!found?.undecided?.length || !found.pattern || !uri.startsWith("file:") || !documents.get(uri)) {
    if (had) {
      undecidedFiles.delete(uri);
      republish(uri);
    }
    return;
  }
  const cwd = (await projectFor(uri))?.root ?? dirname(fileURLToPath(uri));
  const now: Undecided = { pattern: found.pattern, undecided: found.undecided, cwd };
  undecidedFiles.set(uri, now);
  if (had && questionKey(had) === questionKey(now) && had.undecided.join() === now.undecided.join()) return;
  republish(uri);
  void notifyLanguage(now);
}

function republish(uri: string): void {
  const doc = documents.get(uri);
  if (doc) void publish(doc);
}

/** The language question for an open file, unless it was answered Not now this session. */
function languageQuestion(uri: string): Undecided | undefined {
  const u = undecidedFiles.get(uri);
  return u && !notNow.has(questionKey(u)) ? u : undefined;
}

/**
 * Asks with a notification too, once a session per name. VS Code hides a
 * notification after a few seconds, so the question also waits on the file, as
 * a diagnostic with its answers as quick fixes.
 */
async function notifyLanguage(u: Undecided): Promise<void> {
  const key = questionKey(u);
  if (notified.has(key) || notNow.has(key)) return;
  notified.add(key);
  const later = "Not now";
  const choice = await connection.window.showInformationMessage(languageMessage(u), ...u.undecided.map((title) => ({ title })), { title: later });
  if (choice) await answerLanguage(u.cwd, u.pattern, choice.title === later ? undefined : choice.title);
}

const languageMessage = (u: Undecided) => `Which language are ${u.pattern} files in this project? The answer goes in .gitattributes.`;

/**
 * Answers the language question for PATTERN: NAME is saved in .gitattributes with
 * `terms language`, so the index and every editor read such files alike, and every
 * open file is read again; without NAME (Not now) the question goes for the session.
 */
async function answerLanguage(cwd: string, pattern: string, name: string | undefined): Promise<void> {
  if (name === undefined) {
    notNow.add(`${cwd}\u0000${pattern}`);
    for (const [uri, u] of undecidedFiles) if (u.cwd === cwd && u.pattern === pattern) republish(uri);
    return;
  }
  const { error } = await run(["language", pattern, name], cwd, 10_000);
  if (error) {
    void connection.window.showErrorMessage(`terms language: ${error}`);
    return;
  }
  // The attribute decides now: every open file is read again, and the index with them.
  commentCache.clear();
  cache.clear();
  refCache.clear();
  for (const doc of documents.all()) void publish(doc);
  void connection.sendNotification(CODE_TOKENS_CHANGED);
  for (const project of projects.values()) void (await project)?.refreshIndex();
}

/**
 * What the term list's words are looked for in, in a document of LANGUAGE (by its
 * name when not given): all of Markdown, and the comments of code (P29), with
 * `code` set so its code names are split; undefined for a commit message, and for
 * a file whose comments are not known.
 */
async function termText(uri: string, text: string, version: string | number, language?: string): Promise<{ text: string; code: boolean } | undefined> {
  if (language === "markdown" || (language === undefined && /\.(?:md|markdown)$/i.test(uri))) return { text, code: false };
  if (language !== undefined && COMMIT_MESSAGES.has(language)) return undefined;
  const comments = await commentsOf(uri, text, version, language);
  return comments === undefined ? undefined : { text: comments, code: true };
}

/** Sent when what a file that is not Markdown is coloured with changed: the references it resolves against, or the term list. */
const CODE_TOKENS_CHANGED = "hitm/codeTokensChanged";

/** Whether a document's words are read at all: Markdown, and any other file but a commit message, in its comments if it has some. */
const readsTerms = (doc: TextDocument) => !COMMIT_MESSAGES.has(doc.languageId);

/**
 * The references a document cites, read as the panel reads a reply: Markdown and
 * a commit message whole, code in its comments, and in a language whose comments
 * are not known, the decisions it cites anywhere, whose form is specific enough.
 */
async function findRefs(doc: TextDocument, refs: DocumentReferences, index: DocumentIndex): Promise<FoundRef[]> {
  const text = doc.getText();
  if (isProse(doc) || COMMIT_MESSAGES.has(doc.languageId)) return refs.find(text);
  const comments = await commentsOf(doc.uri, text, doc.version, doc.languageId);
  return comments === undefined ? citedDecisions(text, index) : refs.find(comments);
}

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
function run(args: string[], cwd: string, timeout: number, input?: string, tool: "terms" | "places" = "terms"): Promise<{ out: string; error: string }> {
  return new Promise((resolve) => {
    const child = execFile(binary(tool), args, { cwd, timeout, maxBuffer: 4 << 20 }, (err, stdout, stderr) => {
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
  nameList: NameRules = nameRules([]);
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
    this.nameList = nameRules(this.ruleList);
    this.index = index ?? "";
    // The words changed, so the open documents are coloured again, code by its client; not on the first read.
    if (this.version++) {
      if (canRefreshTokens) void connection.languages.semanticTokens.refresh();
      void connection.sendNotification(CODE_TOKENS_CHANGED);
    }
    for (const doc of documents.all()) {
      if (doc.uri.startsWith("file:") && this.contains(fileURLToPath(doc.uri))) void publish(doc);
    }
  }

  dispose(): void {
    for (const path of this.paths) unwatchFile(path, this.reload);
  }

  contains(path: string): boolean {
    return inside(this.root, path);
  }

  /** A document's path in the project with `/` separators, as "not this idea here" marks name it; undefined outside. */
  pathOf(uri: string): string | undefined {
    if (!uri.startsWith("file:")) return undefined;
    const path = fileURLToPath(uri);
    return this.contains(path) ? relative(this.root, path).split(sep).join("/") : undefined;
  }

  /** Brings the index up to date, as `terms where` does before it answers. */
  async refreshIndex(): Promise<void> {
    const { error } = await run(["index"], this.root, 60_000, undefined, "places");
    if (error) log(`places index failed in ${this.root}: ${error}`);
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
  /** The places marked "not this idea here", left out of the rest, where Count here again takes a not-here mark back. */
  marked: TermHit[];
}

const cache = new Map<string, Reading>();

const byPlace = (a: TermHit, b: TermHit) => a.line - b.line || a.start - b.start;

/**
 * The words of a document of LANGUAGE (by its name when not given): in Markdown
 * its prose; in code its comments, read as Markdown, and their code names, split (P29).
 */
async function read(project: Project, uri: string, text: string, version: string | number, language?: string): Promise<Reading> {
  const key = `${project.termsPath}:${project.version}:${language}:${version}`;
  const had = cache.get(uri);
  if (had?.key === key) return had;
  const path = project.pathOf(uri);
  const source = await termText(uri, text, version, language);
  // Everything found, then the places marked "not this idea here" taken out and kept, so they can be counted again.
  const found: Scan = scan(project.ruleList, source?.text ?? "");
  const named = source?.code ? findInNames(project.nameList, found) : { hits: [], near: [], rest: found.rest };
  const all = [...found.hits, ...named.hits, ...findNear(project.nearList, { lines: found.lines, rest: named.rest }), ...named.near];
  const anyMarks = path !== undefined && project.entries.some((e) => e.notHere?.some((d) => d.path === path));
  const isMarked = (h: TermHit) => anyMarks && markedHere(h, path!, found.lines);
  const kept = all.filter((h) => !isMarked(h));
  const near = kept.filter((h): h is NearHit => "kind" in h);
  const hints = nearHints(near).sort(byPlace);
  const reading: Reading = {
    key,
    hits: [...kept.filter((h) => !("kind" in h)), ...inflectedUses(near)].sort(byPlace),
    hints,
    retiredInflections: hints.filter((h) => h.kind === "inflection"),
    marked: all.filter(isMarked).sort(byPlace),
  };
  cache.set(uri, reading);
  return reading;
}

async function hitsIn(project: Project, uri: string, text: string, version: string | number, language?: string): Promise<TermHit[]> {
  return (await read(project, uri, text, version, language)).hits;
}

async function hintsIn(project: Project, uri: string, text: string, version: string | number, language?: string): Promise<NearHit[]> {
  return (await read(project, uri, text, version, language)).hints;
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
  const project = doc && readsTerms(doc) && (await projectFor(uri));
  if (!doc || !project) return undefined;
  const hit = hitAt(await hitsIn(project, uri, doc.getText(), doc.version, doc.languageId), line, character);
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
  const project = doc && readsTerms(doc) && (await projectFor(uri));
  const hint = doc && project && hitAt(await hintsIn(project, uri, doc.getText(), doc.version, doc.languageId), line, character);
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
/** The server's command for "count here again", taking a not-here mark back: `terms reopen N @ path:line:col`. */
const COUNT_AGAIN = "hitm.terms.countAgain";
/** Diagnostic code of the language question on a file whose name several lexers claim (P94). */
const LANGUAGE = "language";
/** The server's command answering it: `terms language PATTERN NAME`, or Not now without NAME. */
const ANSWER_LANGUAGE = "hitm.terms.language";

/**
 * Flags each retired word in an open document of a project, and hints at near
 * matches with the faint Hint level, which the Problems panel leaves out; other
 * documents get none. In code, its comments (P29); a retired word in a code name
 * carries the name and what it is renamed to, so an editor can offer its
 * language's rename (VS Code's client does).
 */
async function publish(doc: TextDocument): Promise<void> {
  if (!readsTerms(doc)) return;
  const project = await projectFor(doc.uri);
  const diagnostics: Diagnostic[] = [];
  if (project) {
    const text = doc.getText();
    const lines = splitLines(text);
    const { hits, hints } = await read(project, doc.uri, text, doc.version, doc.languageId);
    // A newer version is published by its own change.
    if (documents.get(doc.uri)?.version !== doc.version) return;
    // ADR 20261216-172619: an ADR is never rewritten, so a retired word in one is not flagged.
    const path = project.pathOf(doc.uri);
    const adr = path !== undefined && isDecisionFile(path);
    for (const h of adr ? [] : retiredHits(hits)) {
      const fix = h.name && nameFix(h, lines);
      const message = fix ? retiredNameMessage(h, fix.name) : retiredMessage(h);
      diagnostics.push({ range: range(h), severity: DiagnosticSeverity.Warning, source: SOURCE, code: RETIRED, message, ...(fix ? { data: { rename: fix } } : {}) });
    }
    for (const h of hints) {
      if (adr && isRetired(h.entry, h.word)) continue;
      // What a near match's card needs, so an editor can draw one (VS Code's client does).
      const fix = h.name && isRetired(h.entry, h.word) ? nameFix(h, lines) : undefined;
      const data: NearData = { entry: cardEntry(h.entry), word: h.word, matched: h.matched, kind: h.kind, ...(fix ? { rename: fix } : {}) };
      diagnostics.push({ range: range(h), severity: DiagnosticSeverity.Hint, source: SOURCE, code: NEAR, message: nearMessage(h), data });
    }
  }
  const question = languageQuestion(doc.uri);
  if (question) {
    // The question waits on the file's first line until answered: a notification hides too soon.
    const end = splitLines(doc.getText())[0]?.length ?? 0;
    const message = `${languageMessage(question)} A quick fix answers.`;
    diagnostics.push({ range: { start: { line: 0, character: 0 }, end: { line: 0, character: end } }, severity: DiagnosticSeverity.Information, source: SOURCE, code: LANGUAGE, message });
  }
  void connection.sendDiagnostics({ uri: doc.uri, version: doc.version, diagnostics });
}

/** A retired word's diagnostic in a code name: `"popUp" has "pop-up", retired: use "hover card" (T1)`. */
function retiredNameMessage(h: TermHit, name: string): string {
  return `"${name}" has "${h.word}", retired: use "${h.entry.term}" (T${h.entry.id})`;
}

/** A code name with a retired word, and the name with the term in its place, in the name's style (P29). */
interface NameFix {
  name: string;
  to: string;
}

/** The fix for a retired word in the code name it is in, on the document's LINES. */
function nameFix(h: TermHit, lines: string[]): NameFix | undefined {
  const n = h.name;
  if (!n) return undefined;
  const name = lines[n.line].slice(n.start, n.end);
  return { name, to: renamed(name, h.start - n.start, h.end - n.start, h.entry.term) };
}

/** Where an entry is defined: its section in the glossary once a glossary sync has run, else its entry in the term list. */
async function definition(project: Project, entry: TermEntry): Promise<Location | undefined> {
  const glossary = glossaryPath(project.index);
  if (glossary) {
    const file = await textOf(join(project.root, glossary));
    const place = file && entryInGlossary(file.text, await hitsIn(project, file.uri, file.text, file.version, "markdown"), entry);
    if (file && place) return location(file.uri, place);
  }
  const list = await readText(project.termsPath);
  const place = list === undefined ? undefined : entryInList(list, entry);
  return place && location(pathToFileURL(project.termsPath).href, place);
}

/** Whether the editor can be asked to colour its documents again; VS Code can. */
let canRefreshTokens = false;
/**
 * Whether colours are registered for Markdown alone, once initialized. Every
 * file is synced for the decisions it cites, and a provider for all of them could
 * take a language's own colours away. An editor that cannot register them later
 * gets them for every file, empty but for Markdown.
 */
let tokensLater = false;
const TOKENS_LEGEND = { tokenTypes: [...TOKEN_TYPES, ...REF_TOKEN_TYPES], tokenModifiers: [] };
/**
 * Whether the client shows a transcript's read-only view, so places in conversations
 * can be listed (ADR 20261221-084952); VS Code's does, another editor gets places in files.
 */
let transcriptViews = false;
/** The client's command that opens Find references at a place, which an ADR's lens runs (ADR 20261221-084953); none, no lens. */
let referencesCommand = "";
/** Whether the editor can be asked for the lenses again, once the index changes. */
let canRefreshLenses = false;

connection.onInitialize(({ capabilities, workspaceFolders, initializationOptions }) => {
  // Renaming a term (P28) also renames its code names and the term list, which only VS Code's client does.
  const options = initializationOptions as { renamesTerms?: boolean; transcriptViews?: boolean; referencesCommand?: string } | undefined;
  const renamesTerms = !!options?.renamesTerms;
  transcriptViews = !!options?.transcriptViews;
  referencesCommand = typeof options?.referencesCommand === "string" ? options.referencesCommand : "";
  canRefreshLenses = !!capabilities.workspace?.codeLens?.refreshSupport;
  canRefreshTokens = !!capabilities.workspace?.semanticTokens?.refreshSupport;
  tokensLater = !!capabilities.textDocument?.semanticTokens?.dynamicRegistration;
  canConfigure = !!capabilities.workspace?.configuration;
  folders = (workspaceFolders ?? [])
    .filter((f) => f.uri.startsWith("file:"))
    .map((f) => fileURLToPath(f.uri))
    .sort((a, b) => b.length - a.length);
  return {
    capabilities: {
      textDocumentSync: TextDocumentSyncKind.Incremental,
      hoverProvider: true,
      definitionProvider: true,
      referencesProvider: true,
      ...(renamesTerms ? { renameProvider: { prepareProvider: true } } : {}),
      ...(tokensLater ? {} : { semanticTokensProvider: { legend: TOKENS_LEGEND, full: true } }),
      documentLinkProvider: {},
      ...(referencesCommand ? { codeLensProvider: {} } : {}),
      codeActionProvider: { codeActionKinds: [CodeActionKind.QuickFix] },
      executeCommandProvider: { commands: [NOT_HERE, RETIRE_TOO, COUNT_AGAIN, ANSWER_LANGUAGE] },
    },
  };
});

connection.onInitialized(() => {
  if (tokensLater) void connection.client.register(SemanticTokensRegistrationType.type, { documentSelector: [{ language: "markdown" }], legend: TOKENS_LEGEND, full: true });
});

/**
 * Colours every word with a card: a settled term, a retired word, an open entry's
 * word, each its own type; and every reference with one (P68), as the panel
 * colours them: a link, a ticket, a missing item. A term word inside a reference
 * takes the reference's colour.
 */
connection.languages.semanticTokens.on(async ({ textDocument }) => {
  const doc = documents.get(textDocument.uri);
  if (!doc || !isProse(doc)) return { data: [] };
  const project = await projectFor(textDocument.uri);
  const refs = await resolvedRefs(textDocument.uri);
  const tokens: Array<Place & { type: number }> = refs.map(refToken);
  const covered = (h: TermHit) => refs.some(({ found: r }) => r.line === h.line && r.start < h.end && h.start < r.end);
  for (const h of project ? await hitsIn(project, doc.uri, doc.getText(), doc.version, "markdown") : []) {
    if (!covered(h)) tokens.push({ line: h.line, start: h.start, end: h.end, type: TOKEN_TYPES.indexOf(tokenType(h)) });
  }
  return { data: encodeTokens(tokens) };
});

/** A reference as a token of its type, numbered after the term types as the legend lists them. */
function refToken({ found, at }: Resolved): Place & { type: number } {
  return { line: found.line, start: found.start, end: found.end, type: TOKEN_TYPES.length + REF_TOKEN_TYPES.indexOf(refTokenType(at)) };
}

/**
 * The references a file that is not Markdown cites (P36, P89), and the term words
 * in its comments (P29), as tokens of the Markdown legend's types. They are not
 * semantic tokens: a provider for every file could take a language's own colours
 * away. VS Code's client draws them as decorations, in Markdown's colours, and
 * asks again when CODE_TOKENS_CHANGED says they changed. A term word inside a
 * reference takes the reference's colour, as in Markdown.
 */
connection.onRequest("hitm/codeTokens", async ({ uri }: { uri: string }): Promise<Array<Place & { type: number }>> => {
  const doc = documents.get(uri);
  if (!doc || isProse(doc)) return [];
  const refs = await resolvedRefs(uri);
  const tokens = refs.map(refToken);
  // ADR 20261209-101043: term words in code count in comments, drawn as decorations, not semantic tokens.
  const project = readsTerms(doc) ? await projectFor(uri) : undefined;
  const covered = (h: TermHit) => refs.some(({ found: r }) => r.line === h.line && r.start < h.end && h.start < r.end);
  for (const h of project ? await hitsIn(project, uri, doc.getText(), doc.version, doc.languageId) : []) {
    if (!covered(h)) tokens.push({ line: h.line, start: h.start, end: h.end, type: TOKEN_TYPES.indexOf(tokenType(h)) });
  }
  return tokens;
});

connection.onHover(async ({ textDocument, position }): Promise<Hover | null> => {
  const found = await hitUnder(textDocument.uri, position.line, position.character);
  if (!found) {
    const ref = await refUnder(textDocument.uri, position.line, position.character);
    return ref ? { contents: { kind: MarkupKind.Markdown, value: refMarkdown(ref.at) }, range: range(ref.found) } : null;
  }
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
  if (found) return (await definition(found.project, found.entry)) ?? null;
  return (await refUnder(textDocument.uri, position.line, position.character))?.target ?? null;
});

connection.onReferences(async ({ textDocument, position, context }) => {
  const found = await entryUnder(textDocument.uri, position.line, position.character);
  if (found) return references(found.project, found.entry, context.includeDeclaration);
  const cited = await citedUnder(textDocument.uri, position.line, position.character);
  return cited ? citedReferences(cited.root, cited.at, context.includeDeclaration) : null;
});

/**
 * Each file where ENTRY's words appear, with its text and the places: every place
 * the index counts, inflections of retired words too, as `terms where` lists them.
 * It brings the index up to date first, then reads the files the index names and
 * the project's open files, since an unsaved edit may have added or removed some.
 */
async function placesOf(project: Project, entry: TermEntry): Promise<Array<{ uri: string; text: string; hits: TermHit[] }>> {
  await project.refreshIndex();
  const paths = new Set([...indexedFiles(project.index, entry.words).keys()].map((p) => join(project.root, p)));
  const open = new Map<string, string>();
  for (const doc of documents.all()) {
    if (!doc.uri.startsWith("file:") || !readsTerms(doc)) continue;
    const path = fileURLToPath(doc.uri);
    if (project.contains(path)) {
      paths.add(path);
      open.set(path, doc.languageId);
    }
  }
  const out: Array<{ uri: string; text: string; hits: TermHit[] }> = [];
  for (const path of [...paths].sort()) {
    const file = await textOf(path);
    if (!file) continue;
    // A file on disk is read by its name, Markdown or the comments of code, as the index read it.
    const { hits, retiredInflections } = await read(project, file.uri, file.text, file.version, open.get(path));
    const own = [...hits, ...retiredInflections].filter((h) => h.entry.id === entry.id).sort(byPlace);
    if (own.length) out.push({ uri: file.uri, text: file.text, hits: own });
  }
  return out;
}

/**
 * Every place in the project's Markdown and code comments where ENTRY's words
 * appear, inflected too, as `terms where` lists them; its definition first when
 * asked, unless it is one.
 */
async function references(project: Project, entry: TermEntry, withDefinition: boolean): Promise<Location[]> {
  const out: Location[] = [];
  for (const { uri, hits } of await placesOf(project, entry)) out.push(...hits.map((h) => location(uri, h)));
  if (withDefinition) {
    const def = await definition(project, entry);
    if (def && !out.some((l) => sameStart(l, def))) out.unshift(def);
  }
  // ADR 20261221-084952: then the places in conversations, in their transcripts' views.
  const words = new Set(entry.words);
  const index = readPlacesIndex(project.index);
  out.push(...(await talkLocations(project.root, index, talkPlaces(index, "terms", (w) => words.has(w)))));
  return out;
}

const sameStart = (a: Location, b: Location) =>
  a.uri === b.uri && a.range.start.line === b.range.start.line && a.range.start.character === b.range.start.character;

/** An entry as a card shows it, without its marks. */
function cardEntry(e: TermEntry): TermEntry {
  return { id: e.id, status: e.status, idea: e.idea, rec: e.rec, term: e.term, words: e.words, ...(e.origin ? { origin: e.origin } : {}) };
}

/** What a near-match hint carries for its card. */
interface NearData {
  entry: TermEntry;
  word: string;
  matched: string;
  kind: NearHit["kind"];
  /** In a code name, the name and what it is renamed to. */
  rename?: NameFix;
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
  // The project's folder too, where the client looks for the entry's code names (P93).
  return { entry: cardEntry(hit.entry), word: hit.word, matched: hit.matched, spread: { places, files: files.size }, root: project.root };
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
/** The answer: the definition and, when asked, the references; the entry and its project's folder, for its code names (P93). */
interface TermAnswer {
  definition: Location | null;
  references: Location[];
  entry: TermEntry | null;
  root: string | null;
}

connection.onRequest("hitm/term", async ({ folder, id, references: all }: TermRequest): Promise<TermAnswer> => {
  const project = await projectIn(folder);
  const entry = project?.entries.find((e) => e.id === id);
  if (!project || !entry) return { definition: null, references: [], entry: null, root: null };
  return {
    definition: (await definition(project, entry)) ?? null,
    references: all ? await references(project, entry, true) : [],
    entry: cardEntry(entry),
    root: project.root,
  };
});

// ---- Renaming a term (P28) ----

/**
 * F2 on a word: the term, or an inflection of it, renames the term, starting from
 * the term as the list writes it. A retired word is not renamed: its Replace writes
 * the term. Elsewhere it is not this server's, so the language's own rename may take it.
 */
connection.onPrepareRename(async ({ textDocument, position }) => {
  const found = await hitUnder(textDocument.uri, position.line, position.character);
  if (!found) return null;
  const { hit } = found;
  const e = hit.entry;
  if (e.status !== "settled") throw new ResponseError(0, `T${e.id} is open: settle it before renaming it.`);
  if (isRetired(e, hit.word)) {
    throw new ResponseError(0, `"${oneLine(hit.matched)}" is retired: Replace writes "${e.term}" (T${e.id}) here; rename the term from one of its places.`);
  }
  return { range: range(hit), placeholder: e.term };
});

/** VS Code's client renames a term itself (hitm/renameEdit, then hitm/renamed), with its code names. */
connection.onRenameRequest(() => null);

/** The term at a place F2 renames, for VS Code's client: the entry and its project. */
connection.onRequest("hitm/renameTarget", async ({ uri, line, character }: { uri: string; line: number; character: number }) => {
  const found = await hitUnder(uri, line, character);
  if (!found || found.hit.entry.status !== "settled" || isRetired(found.hit.entry, found.hit.word)) return null;
  return { folder: found.project.root, id: found.hit.entry.id };
});

/** One file's edits for a rename. */
interface FileRename {
  uri: string;
  edits: RenameEdit[];
}

/** What a rename of term ID in FOLDER's project to TO writes, or why it cannot be. */
interface RenameAnswer {
  problem?: string;
  files: FileRename[];
  /** The files to move, to their final paths, then the folders named after the term, deepest first; by URI (P97). */
  moves?: Array<{ from: string; to: string; folder: boolean }>;
  /** Files and folders named after the term that are not moved, as another has the new name; relative to the root. */
  taken?: Taken[];
  entry: TermEntry | null;
  root: string | null;
}

connection.onRequest("hitm/renameEdit", async ({ folder, id, to }: { folder: string; id: number; to: string }): Promise<RenameAnswer> => {
  const project = await projectIn(folder);
  const entry = project?.entries.find((e) => e.id === id);
  if (!project || !entry) return { problem: `T${id} is not in this project's term list.`, files: [], entry: null, root: null };
  const name = to.replace(/\s+/g, " ").trim();
  const problem = renameProblem(project.entries, entry, name);
  if (problem) return { problem, files: [], entry: cardEntry(entry), root: project.root };
  const files = new Map<string, FileRename>();
  const markdown = new Map<string, string>();
  const own = (uri: string) => {
    const path = project.pathOf(uri);
    return path !== undefined && !isDecisionFile(path);
  };
  // ADR 20261216-172554: the files and folders named after the term are renamed too.
  const paths = await projectFiles(project.root);
  const { moves, taken } = fileMoves(paths, project.nameList, entry.term, name);
  const known = knownPaths(paths);
  // ADR 20261216-172618: an ADR is never rewritten, so its places are left.
  for (const { uri, text, hits } of await placesOf(project, entry)) {
    if (!own(uri)) continue;
    const lines = splitLines(text);
    // ADR 20261216-172620: a word naming a file that keeps its name stays, so it still names that file.
    const edits = renameEdits(lines, hits, entry, name).filter((e) => !namesKeptFile(lines[e.line] ?? "", e, known, moves));
    files.set(uri, { uri, edits });
    if (/\.(md|markdown)$/i.test(uri)) markdown.set(uri, text);
  }
  // ADR 20261208-160112: a diagram cites a term as [[term]] in a label, which prose reading skips.
  for (const path of await filesHolding(project.root, [`[[${entry.term}`], true)) {
    const file = await textOf(path);
    if (file && own(file.uri)) markdown.set(file.uri, file.text);
  }
  for (const [uri, text] of markdown) {
    const labels = diagramEdits(text, entry.term, name);
    if (!labels.length) continue;
    const file = files.get(uri) ?? { uri, edits: [] };
    file.edits.push(...labels);
    files.set(uri, file);
  }
  // ADR 20261216-172608: the paths to the renamed files and folders written in Markdown.
  if (moves.length) {
    const names = [...new Set(moves.map((m) => m.from.split("/").pop()!))];
    const add = (uri: string, edits: RenameEdit[]) => {
      if (!edits.length) return;
      // A path is written first, so a place in it is not written over it.
      const had = files.get(uri);
      files.set(uri, { uri, edits: [...edits, ...(had?.edits ?? [])] });
    };
    for (const path of await filesHolding(project.root, names, false)) {
      const file = await textOf(path);
      if (file) add(file.uri, pathEdits(file.text, project.pathOf(file.uri) ?? "", known, moves));
    }
    // ADR 20261216-172602: a file that moves to a renamed folder: no language renames the paths that import it.
    const folders = [...new Set(moves.filter((m) => m.folder).map((m) => m.from.split("/").pop()!))];
    for (const path of await filesHolding(project.root, folders, false, ["*", ":!*.md", ":!*.markdown"])) {
      const file = await textOf(path);
      const at = file && project.pathOf(file.uri);
      if (file && at !== undefined && !isDecisionFile(at)) add(file.uri, importPathEdits(file.text, at, known, moves));
    }
  }
  const uri = (p: string) => pathToFileURL(join(project.root, p)).href;
  return {
    files: [...files.values()].filter((f) => f.edits.length),
    moves: moves.map((m: FileMove) => ({ from: uri(m.from), to: uri(m.to), folder: m.folder })),
    taken,
    entry: cardEntry(entry),
    root: project.root,
  };
});

/** The project's own files, relative to ROOT with `/`, as git lists them: tracked, or new and not ignored. */
function projectFiles(root: string): Promise<string[]> {
  return new Promise((resolve) => {
    const args = ["-C", root, "ls-files", "-z", "--cached", "--others", "--exclude-standard"];
    execFile("git", args, { timeout: 30_000, maxBuffer: 256 << 20 }, (err, out) => resolve(err ? [] : out.split("\0").filter(Boolean)));
  });
}

/** The project's files in PATHSPECS (Markdown unless given) that hold one of TEXTS, as git finds them, tracked or not ignored; none outside git. */
function filesHolding(root: string, texts: string[], ignoreCase: boolean, pathspecs = ["*.md", "*.markdown"]): Promise<string[]> {
  if (!texts.length) return Promise.resolve([]);
  return new Promise((resolve) => {
    const args = ["-C", root, "grep", "-l", "-I", ...(ignoreCase ? ["-i"] : []), "-F", "--untracked", "-z", ...texts.flatMap((t) => ["-e", t]), "--", ...pathspecs];
    execFile("git", args, { timeout: 30_000, maxBuffer: 16 << 20 }, (err, out) => {
      resolve(err ? [] : out.split("\0").filter(Boolean).map((p) => join(root, p)));
    });
  });
}


/** Once the client applied a rename: `terms rename` makes TO the term, the old one retired. */
// ADR 20261216-135417: the old term becomes a retired word of the entry, so missed places are flagged.
connection.onRequest("hitm/renamed", async ({ folder, id, to }: { folder: string; id: number; to: string }): Promise<{ error: string }> => {
  const project = await projectIn(folder);
  if (!project) return { error: `no term list for ${folder}` };
  const { error } = await run(["rename", String(id), to.replace(/\s+/g, " ").trim()], project.root, 30_000);
  await project.load();
  return { error };
});

/**
 * Quick fixes on a retired word: replace it with the term, or mark it "not this
 * idea here"; and on a near match (P80). On a place marked "not this idea here",
 * which has no diagnostic, Count here again, to take the not-here mark back.
 */
connection.onCodeAction(async ({ textDocument, range: wanted, context }) => {
  const own = context.diagnostics.filter((d) => d.source === SOURCE);
  const question = own.some((d) => d.code === LANGUAGE) ? languageQuestion(textDocument.uri) : undefined;
  const answers = question ? languageActions(question, own.filter((d) => d.code === LANGUAGE)) : [];
  return [...answers, ...(await termActions(textDocument.uri, wanted, own.filter((d) => d.code !== LANGUAGE)))];
});

/** The answers to the language question, as quick fixes: each lexer that claims the name, then Not now. */
function languageActions(u: Undecided, diagnostics: Diagnostic[]): CodeAction[] {
  const action = (title: string, name?: string): CodeAction => ({
    title,
    kind: CodeActionKind.QuickFix,
    diagnostics,
    command: { title, command: ANSWER_LANGUAGE, arguments: [u.cwd, u.pattern, name ?? null] },
  });
  return [...u.undecided.map((name, i) => ({ ...action(`Read ${u.pattern} files as ${name}`, name), ...(i === 0 ? { isPreferred: true } : {}) })), action("Not now")];
}

/** Quick fixes on term words: retired words, near matches, code names and the places a not-here mark covers. */
async function termActions(uri: string, wanted: Range, own: Diagnostic[]): Promise<CodeAction[]> {
  const doc = documents.get(uri);
  const project = doc && readsTerms(doc) ? await projectFor(uri) : undefined;
  if (!doc || !project) return [];
  const text = doc.getText();
  const lines = splitLines(text);
  const reading = await read(project, doc.uri, text, doc.version, doc.languageId);
  const hits = reading.hits;
  const path = project.pathOf(doc.uri);
  const actions: CodeAction[] = [];
  for (const d of own) {
    if (d.code === NEAR) {
      const hint = hitAt(reading.hints, d.range.start.line, d.range.start.character);
      if (hint) actions.push(...(hint.name ? nameActions(doc, hint, d, lines, path) : nearActions(doc, hint, d, lines, path)));
      continue;
    }
    const hit = hitAt(hits, d.range.start.line, d.range.start.character);
    if (!hit || !isRetired(hit.entry, hit.word)) continue;
    if (hit.name) {
      actions.push(...nameActions(doc, hit, d, lines, path));
      continue;
    }
    const term = replacement(hit.matched, hit.entry.term);
    actions.push({
      title: `Replace with "${term}"`,
      kind: CodeActionKind.QuickFix,
      diagnostics: [d],
      isPreferred: true,
      edit: { changes: { [doc.uri]: [TextEdit.replace(range(hit), term)] } },
    });
    if (path === undefined) continue;
    const title = notHereTitle(hit.matched, hit.entry);
    actions.push({
      title,
      kind: CodeActionKind.QuickFix,
      diagnostics: [d],
      command: { title, command: NOT_HERE, arguments: [doc.uri, hit.entry.id, hit.line + 1, charColumn(lines[hit.line], hit.start)] },
    });
  }
  if (path !== undefined) actions.push(...countAgainActions(doc.uri, reading.marked, wanted, lines));
  return actions;
}

/**
 * Count here again on each place in WANTED that is marked "not this idea here": a
 * word, a near match, or a word in a code name, whose not-here mark names the whole name.
 */
function countAgainActions(uri: string, marked: TermHit[], wanted: Range, lines: string[]): CodeAction[] {
  // ADR 20261209-112600: Count here again on Cmd+., where a not-here mark applies, with no diagnostic there.
  const { start: s, end: e } = wanted;
  const inside = (p: Place) => s.line <= p.line && p.line <= e.line && (p.line > s.line || p.end >= s.character) && (p.line < e.line || p.start <= e.character);
  const seen = new Set<string>();
  const actions: CodeAction[] = [];
  for (const h of marked) {
    const at = markPlace(h);
    const key = `${h.entry.id}:${at.line}:${at.start}`;
    if (!inside(at) || seen.has(key)) continue;
    seen.add(key);
    const title = countAgainTitle(h.matched, h.entry, h.name && lines[at.line].slice(at.start, at.end));
    actions.push({ title, kind: CodeActionKind.QuickFix, command: { title, command: COUNT_AGAIN, arguments: [uri, h.entry.id, at.line + 1, charColumn(lines[at.line], at.start)] } });
  }
  return actions;
}

/**
 * The text `terms` is given for a document, from stdin: the whole of it, unsaved
 * edits included; in code the tool reads its comments as the server does (P91).
 */
function textForTerms(uri: string): string | undefined {
  return documents.get(uri)?.getText();
}

/** Takes back "not this idea here" at LINE and COLUMN (from 1) of the document: `terms reopen N @ path:line:col`. */
async function countAgain(uri: string, id: number, line: number, column: number): Promise<void> {
  const project = await projectFor(uri);
  const path = project?.pathOf(uri);
  if (!project || path === undefined) return;
  const text = textForTerms(uri);
  const argv = ["reopen", String(id), "@", `${path}:${line}:${column}`, ...(text === undefined ? [] : ["--text", "-"])];
  const { error } = await run(argv, project.root, 10_000, text);
  if (error) {
    void connection.window.showErrorMessage(`terms reopen: ${error}`);
    return;
  }
  await project.load();
}

/**
 * The quick fixes on a retired word in a code name (P29): Replace, in this comment,
 * with the name written with the term in its style, not preferred, since the name
 * itself keeps its word until it is renamed; and "not this idea here", for the
 * whole name, which `terms rm -w NAME` marks.
 */
function nameActions(doc: TextDocument, hit: TermHit, d: Diagnostic, lines: string[], path: string | undefined): CodeAction[] {
  const name = hit.name;
  const fix = nameFix(hit, lines);
  if (!name || !fix) return [];
  // ADR 20261209-110848: Replace on a code name is offered, but not preferred.
  const actions: CodeAction[] = [
    {
      title: `Replace with "${fix.to}" in this comment`,
      kind: CodeActionKind.QuickFix,
      diagnostics: [d],
      edit: { changes: { [doc.uri]: [TextEdit.replace(range(name), fix.to)] } },
    },
  ];
  if (path === undefined) return actions;
  const title = notHereTitle(hit.matched, hit.entry, fix.name);
  actions.push({
    title,
    kind: CodeActionKind.QuickFix,
    diagnostics: [d],
    command: { title, command: NOT_HERE, arguments: [doc.uri, hit.entry.id, name.line + 1, charColumn(lines[name.line], name.start), fix.name] },
  });
  return actions;
}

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
    const title = notHereTitle(matched, hit.entry);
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
    const text = textForTerms(uri);
    const where = `${path}:${line}:${column}`;
    const argv = ["rm", String(id), "@", where, ...(near ? ["-w", near] : []), ...(text === undefined ? [] : ["--text", "-"])];
    const { error } = await run(argv, project.root, 10_000, text);
    if (error) {
      void connection.window.showErrorMessage(`terms rm: ${error}`);
      return;
    }
    await project.load();
  } else if (command === ANSWER_LANGUAGE) {
    const [cwd, pattern, name] = args as [string, string, string | null];
    await answerLanguage(cwd, pattern, name ?? undefined);
  } else if (command === COUNT_AGAIN) {
    const [uri, id, line, column] = args as [string, number, number, number];
    await countAgain(uri, id, line, column);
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

// ---- References a Markdown file cites (P68) ----

/** The editor's workspace folders, deepest first: a document's references resolve against the one it is in. */
let folders: string[] = [];
/** Whether the editor answers workspace/configuration, for hitm.ticketUrl and hitm.ticketPrefixes. */
let canConfigure = false;

type TicketSettings = Pick<MarkupSettings, "ticketUrl" | "ticketPrefixes">;
let ticketSettings: Promise<TicketSettings> | undefined;
/** Bumped when the settings change, so references found with the old ones are found again. */
let settingsVersion = 0;

/** hitm.ticketUrl and hitm.ticketPrefixes, as the editor has them; none from an editor that has no settings. */
function readSettings(): Promise<TicketSettings> {
  const none: TicketSettings = { ticketUrl: "", ticketPrefixes: [] };
  if (!canConfigure) return Promise.resolve(none);
  return (ticketSettings ??= connection.workspace.getConfiguration("hitm").then(
    (c: { ticketUrl?: unknown; ticketPrefixes?: unknown } | null) => ({
      ticketUrl: typeof c?.ticketUrl === "string" ? c.ticketUrl : "",
      ticketPrefixes: Array.isArray(c?.ticketPrefixes) ? c.ticketPrefixes.filter((p): p is string => typeof p === "string") : [],
    }),
    () => none,
  ));
}

connection.onDidChangeConfiguration(() => {
  ticketSettings = undefined;
  settingsVersion++;
  if (canRefreshTokens) void connection.languages.semanticTokens.refresh();
  void connection.sendNotification(CODE_TOKENS_CHANGED);
});

/**
 * One folder's document items, read from its Markdown files as the panel reads
 * them (src/core/documentStore.ts) and again when one changes; its ticket records
 * in `.claude/tickets/`; and its files.
 */
class DocRoot {
  readonly dir: string;
  readonly files: FileResolver;
  /** Bumped when a Markdown file changes. */
  version = 0;
  private readonly store: DocumentStore;
  private readonly stop: () => void;
  private items?: Promise<DocItem[]>;
  private context?: IssueContext;
  private finder?: { key: string; refs: DocumentReferences; index: DocumentIndex; settings: TicketSettings };

  constructor(dir: string) {
    this.dir = dir;
    this.files = new FileResolver(dir);
    this.store = new DocumentStore(dir);
    this.stop = watchMarkdown(dir, (files) => {
      this.store.changed(files);
      this.items = undefined;
      this.version++;
      // An item added or removed changes which references exist, and so their colours.
      if (canRefreshTokens) void connection.languages.semanticTokens.refresh();
      void connection.sendNotification(CODE_TOKENS_CHANGED);
    });
  }

  /** The GitHub or GitLab repository origin points at, asked of git and glab once. */
  get issues(): IssueContext {
    return (this.context ??= readIssueContext(this.dir));
  }

  /** What finds references in a document, with the items they resolve against and the ticket settings. */
  async reader(): Promise<{ key: string; refs: DocumentReferences; index: DocumentIndex; settings: TicketSettings }> {
    const version = this.version;
    const settings = await readSettings();
    const key = `${version}:${settingsVersion}`;
    if (this.finder?.key === key) return this.finder;
    const items = await (this.items ??= this.store.read().catch((e: unknown) => {
      log(`reading Markdown files in ${this.dir} failed: ${String(e)}`);
      return [];
    }));
    const refs = new DocumentReferences(items, { ...settings, issues: this.issues, recorded: await this.recorded() });
    this.finder = { key, refs, index: new DocumentIndex(items), settings };
    return this.finder;
  }

  /**
   * The keys the panel has records of. A record is a Markdown file, so the watcher
   * that reads the project's Markdown again reads these again too.
   */
  private async recorded(): Promise<Set<string>> {
    const names = await readdir(join(this.dir, ".claude", "tickets")).catch(() => []);
    return new Set(names.map(keyOfFile).filter((k): k is string => k !== undefined));
  }

  /** The record of a ticket the conversation panel fetched, if there is one. */
  async record(key: string): Promise<TicketRecord | undefined> {
    const text = await readText(join(this.dir, ".claude", "tickets", recordFile(key)));
    return text === undefined ? undefined : parseRecord(text);
  }

  /** Where a ticket's record starts, for Go to definition. */
  recordLocation(key: string): Location {
    return { uri: pathToFileURL(join(this.dir, ".claude", "tickets", recordFile(key))).href, range: range({ line: 0, start: 0, end: 0 }) };
  }

  private indexDir?: Promise<string>;
  private indexRead?: { mtime: number; index: PlacesIndex | undefined };
  private indexRun?: Promise<void>;
  private watched?: string;

  /**
   * The folder `places` keeps this folder's index in: the main checkout of its git
   * repository, so worktrees share one, as `places` finds it; the folder itself outside git.
   */
  placesRoot(): Promise<string> {
    return (this.indexDir ??= new Promise((resolve) =>
      execFile("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: this.dir, timeout: 5000 }, (err, out) => {
        const common = err ? "" : out.trim();
        resolve(common && common.endsWith(`${sep}.git`) ? dirname(common) : this.dir);
      }),
    ));
  }

  /**
   * The index as it is on disk, read again when it changed. The first read watches it,
   * so an ADR's lens counts again when the editor's runs bring it up to date (P105).
   */
  async placesIndex(): Promise<PlacesIndex | undefined> {
    const path = join(await this.placesRoot(), ".claude", "hitm", "index.json");
    if (!this.watched) {
      this.watched = path;
      watchFile(path, { interval: 2000 }, this.indexChanged);
    }
    const mtime = await stat(path).then((s) => s.mtimeMs, () => 0);
    if (this.indexRead?.mtime !== mtime) this.indexRead = { mtime, index: mtime ? readPlacesIndex(await readText(path)) : undefined };
    return this.indexRead.index;
  }

  private readonly indexChanged = () => {
    if (canRefreshLenses) void connection.sendRequest("workspace/codeLens/refresh").catch(() => undefined);
  };

  /** Brings the index up to date, as `places where` does before it answers; one run at a time. */
  refreshIndex(): Promise<void> {
    return (this.indexRun ??= run(["index"], this.dir, 60_000, undefined, "places").then(({ error }) => {
      if (error) log(`places index failed in ${this.dir}: ${error}`);
      this.indexRun = undefined;
    }));
  }

  dispose(): void {
    this.stop();
    if (this.watched) unwatchFile(this.watched, this.indexChanged);
  }
}

const docRoots = new Map<string, DocRoot>();

/** The git repository a folder is in, asked once per folder. */
const repos = new Map<string, Promise<string | undefined>>();
function repoOf(folder: string): Promise<string | undefined> {
  let found = repos.get(folder);
  if (!found) {
    found = new Promise((resolve) =>
      execFile("git", ["rev-parse", "--show-toplevel"], { cwd: folder, timeout: 5000 }, (err, out) => resolve(err ? undefined : out.trim() || undefined)),
    );
    repos.set(folder, found);
  }
  return found;
}

/**
 * The folder a document's references resolve against: its workspace folder, else
 * its term list's project, else its git repository. A file in none of them has no
 * references: reading the folder it sits in, the home folder say, could take long.
 */
async function rootFor(uri: string): Promise<DocRoot | undefined> {
  // Source Control's commit message box names its repository.
  const scm = scmInputFolder(uri);
  if (scm) return rootIn(scm);
  if (!uri.startsWith("file:")) return undefined;
  return rootIn(dirname(fileURLToPath(uri)));
}

/** The folder references resolve against for files in DIR, as rootFor finds it. */
async function rootIn(dir: string): Promise<DocRoot | undefined> {
  const found = folders.find((f) => dir === f || dir.startsWith(f + sep)) ?? (await projectIn(dir))?.root ?? (await repoOf(dir));
  if (!found) return undefined;
  return rootAt(found);
}

function rootAt(dir: string): DocRoot {
  let root = docRoots.get(dir);
  if (!root) docRoots.set(dir, (root = new DocRoot(dir)));
  return root;
}

/** Each open document's references, kept while neither its text nor what they resolve against changes. */
const refCache = new Map<string, { key: string; refs: FoundRef[] }>();

const isFile = (path: string) => existsSync(path) && statSync(path).isFile();

/** Whether PATH is inside DIR. */
function inside(dir: string, path: string): boolean {
  const rel = relative(dir, path);
  return !!rel && !rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel);
}

function refTokenType(at: RefAt): (typeof REF_TOKEN_TYPES)[number] {
  return at.kind === "missing" ? "hitmMissingReference" : at.kind === "ticket" ? "hitmTicket" : "hitmReference";
}

/**
 * What an open file holds, for the Lists sidebar's section on the focused file
 * (P96): the terms whose words it uses, as the index counts them, and the ADRs,
 * document references and tickets it cites. Null for a file the server does not have.
 */
connection.onRequest("hitm/fileItems", async ({ uri }: { uri: string }): Promise<FileItems | null> => {
  const doc = documents.get(uri);
  if (!doc) return null;
  const project = readsTerms(doc) ? await projectFor(uri) : undefined;
  const reading = project ? await read(project, uri, doc.getText(), doc.version, isProse(doc) ? "markdown" : doc.languageId) : undefined;
  const hits = reading ? [...reading.hits, ...reading.retiredInflections].map((h) => ({ ...h, entry: cardEntry(h.entry) })) : [];
  const refs = (await resolvedRefs(uri)).map(({ found, at }) => ({ line: found.line, start: found.start, at }));
  return fileItems(hits, refs);
});

/** A reference resolved: what its card shows, and where F12 goes, for a document reference and a file. */
interface Resolved {
  found: FoundRef;
  at: RefAt;
  target?: Location;
}

/** The references a document cites (findRefs), kept while neither its text nor what they resolve against changes. */
async function refsIn(uri: string): Promise<{ root: DocRoot; reader: Awaited<ReturnType<DocRoot["reader"]>>; refs: FoundRef[] } | undefined> {
  const doc = documents.get(uri);
  const root = doc && (await rootFor(uri));
  if (!doc || !root) return undefined;
  const reader = await root.reader();
  const key = `${reader.key}:${doc.version}`;
  let cached = refCache.get(uri);
  if (cached?.key !== key) refCache.set(uri, (cached = { key, refs: await findRefs(doc, reader.refs, reader.index) }));
  return { root, reader, refs: cached.refs };
}

/**
 * What a found reference is: a document reference (missing ones too), a ticket
 * the settings name or the panel has a record of, an issue, or a file that
 * exists; undefined for anything else.
 */
async function resolve(uri: string, root: DocRoot, reader: Awaited<ReturnType<DocRoot["reader"]>>, found: FoundRef): Promise<Resolved | undefined> {
  const ref = found.ref;
  if (ref.kind === "document") {
    const item = ref.missing ? undefined : reader.index.get(ref.key);
    if (!item) return { found, at: { kind: "missing", key: ref.key, lookedIn: reader.index.lookedIn(ref.key) } };
    const needs = (item.needs ?? []).map((k) => ({ key: k, item: reader.index.get(k) }));
    const target: Location = { uri: pathToFileURL(item.path).href, range: { start: { line: item.line - 1, character: 0 }, end: { line: item.line - 1, character: 0 } } };
    const replacedBy = item.decision?.replacedBy ? reader.index.get(decisionKey(item.decision.replacedBy)) : undefined;
    return { found, at: { kind: "document", item, needs, ...(replacedBy ? { replacedBy } : {}) }, target };
  }
  if (ref.kind === "ticket") {
    // A key the settings do not list counts only once the panel has a record of it,
    // so a COVID-19 in prose is not taken for a ticket.
    const record = await root.record(ref.key);
    if (!record && !isIssueKey(ref.key) && !reader.settings.ticketPrefixes.includes(ref.key.split("-")[0])) return undefined;
    const label = shortKey(ref.key, root.issues);
    const card = record && { ...ticketCard(record, false), label };
    // P40: Go to definition opens the record the panel keeps, where there is one.
    const target = record ? root.recordLocation(ref.key) : undefined;
    return { found, at: { kind: "ticket", key: ref.key, label, root: root.dir, url: ticketLink(ref.key, reader.settings.ticketUrl, record?.url), ...(card ? { card } : {}) }, ...(target ? { target } : {}) };
  }
  // A path: beside the document first, as a Markdown link reads it; else as the panel resolves it in the project.
  const docPath = fileURLToPath(uri);
  const near = !isAbsolute(ref.key) && !ref.key.startsWith("~/") ? join(dirname(docPath), ref.key) : undefined;
  let full = near && isFile(near) ? near : undefined;
  if (!full) {
    const name = await root.files.resolve(ref.key);
    if (!name || name.endsWith("/")) return undefined;
    full = isAbsolute(name) ? name : name.startsWith("~/") ? join(homedir(), name.slice(2)) : join(root.dir, name);
  }
  const at = Math.max(0, (ref.line ?? 1) - 1);
  return {
    found,
    at: { kind: "file", path: full, label: inside(root.dir, full) ? relative(root.dir, full).split(sep).join("/") : full, ...(ref.line ? { line: ref.line } : {}) },
    target: { uri: pathToFileURL(full).href, range: { start: { line: at, character: 0 }, end: { line: at, character: 0 } } },
  };
}

/** The reference under a position in a document, resolved. */
async function refUnder(uri: string, line: number, character: number): Promise<Resolved | undefined> {
  const found = await refsIn(uri);
  const ref = found?.refs.find((r) => r.line === line && r.start <= character && character < r.end);
  return found && ref ? resolve(uri, found.root, found.reader, ref) : undefined;
}

/** Every reference a document cites that resolves, for its colours and its links. */
async function resolvedRefs(uri: string): Promise<Resolved[]> {
  const found = await refsIn(uri);
  if (!found) return [];
  const all = await Promise.all(found.refs.map((r) => resolve(uri, found.root, found.reader, r)));
  return all.filter((r): r is Resolved => !!r);
}

/**
 * A ticket's link to its tracker, so a click with Cmd (Ctrl) opens it, as the
 * panel's click does. Document references and files go by definition instead.
 */
connection.onDocumentLinks(async ({ textDocument }) => {
  const links: DocumentLink[] = [];
  for (const { found, at } of await resolvedRefs(textDocument.uri)) {
    if (at.kind === "ticket" && at.url) links.push({ range: range(found), target: at.url, tooltip: `Open ${at.label}` });
  }
  return links;
});

/** A decision as completion and the terminal's links offer it. */
interface DecisionInfo {
  id: string;
  title: string;
  status: string;
  replaced: boolean;
  uri: string;
  line: number;
}

/**
 * The decisions of the project a document or a folder is in, for what VS Code's
 * client offers outside the server's documents: completion in Source Control's
 * commit message box, and links in the terminal (P36).
 */
connection.onRequest("hitm/decisions", async ({ uri, folder }: { uri?: string; folder?: string }): Promise<DecisionInfo[]> => {
  const root = folder ? await rootIn(folder) : uri ? await rootFor(uri) : undefined;
  if (!root) return [];
  const { index } = await root.reader();
  return index.items
    .filter((i) => i.decision)
    .map((i) => ({ id: i.decision!.id, title: i.text, status: i.decision!.status, replaced: i.decision!.replaced, uri: pathToFileURL(i.path).href, line: i.line - 1 }));
});

/**
 * A file's comments, as `terms comments` reads them, for VS Code's client: where a
 * code name is written in comments and where in code, for the language's rename.
 */
connection.onRequest("hitm/comments", async ({ uri, text, language }: { uri: string; text: string; language?: string }): Promise<string | null> => {
  const path = uri.startsWith("file:") ? fileURLToPath(uri) : uri;
  return (await commentReader.read(path, text, language))?.text ?? null;
});

/** What VS Code's client draws a reference's card from (P68), as the panel draws it. */
connection.onRequest("hitm/refAt", async ({ uri, line, character }: { uri: string; line: number; character: number }): Promise<{ at: RefAt | null }> => {
  const ref = await refUnder(uri, line, character);
  return { at: ref?.at ?? null };
});

// ---- Find references for ADRs, tickets and document items (P40) ----

/** What a cited thing is, as Find references asks for it: a document item (an ADR too) or a ticket. */
type CitedAt = { kind: "document"; item: DocItem } | { kind: "ticket"; key: string };

const citedKey = (at: CitedAt) => (at.kind === "document" ? at.item.key : at.key);

/**
 * What Find references at a place is about: the ADR, ticket or document item cited
 * there; else the item defined on that line, such as an ADR's title or a plan item,
 * so an ADR's lens can open its references from its title line.
 */
async function citedUnder(uri: string, line: number, character: number): Promise<{ root: DocRoot; at: CitedAt } | undefined> {
  const ref = await refUnder(uri, line, character);
  const root = await rootFor(uri);
  if (!root) return undefined;
  if (ref?.at.kind === "document") return { root, at: { kind: "document", item: ref.at.item } };
  if (ref?.at.kind === "ticket") return { root, at: { kind: "ticket", key: ref.at.key } };
  if (ref || !uri.startsWith("file:")) return undefined;
  const path = fileURLToPath(uri);
  const item = (await root.reader()).index.items.find((i) => i.path === path && i.line - 1 === line);
  return item ? { root, at: { kind: "document", item } } : undefined;
}

/** Where a cited thing is defined: a document item's line, or a ticket's record when the panel keeps one. */
async function citedDefinition(root: DocRoot, at: CitedAt): Promise<Location | undefined> {
  if (at.kind === "document") return { uri: pathToFileURL(at.item.path).href, range: range({ line: at.item.line - 1, start: 0, end: 0 }) };
  return (await root.record(at.key)) ? root.recordLocation(at.key) : undefined;
}

/**
 * Every place AT is cited: in files, from the index, an open file by its text now;
 * its definition first when asked; then, for a client that shows transcripts, the
 * places in conversations (ADR 20261221-084952), and for a ticket the citations its
 * record quotes from sessions whose transcripts are gone (its 2026-12-21 amendment).
 * ADR 20261221-155253: a plan item and a heading are answered here too, as an ADR is.
 */
async function citedReferences(root: DocRoot, at: CitedAt, withDefinition: boolean): Promise<Location[]> {
  await root.refreshIndex();
  const [index, reader, base] = await Promise.all([root.placesIndex(), root.reader(), root.placesRoot()]);
  const key = citedKey(at);
  const wanted = namesKey(reader.index, key);
  const out: Location[] = [];
  const open = new Set<string>();
  for (const doc of documents.all()) {
    if (!doc.uri.startsWith("file:") || !inside(base, fileURLToPath(doc.uri))) continue;
    open.add(fileURLToPath(doc.uri));
    for (const { found, at: a } of await resolvedRefs(doc.uri)) {
      if ((a.kind === "document" && a.item.key === key) || (a.kind === "ticket" && a.key === key)) out.push(location(doc.uri, found));
    }
  }
  const byPath = new Map<string, Array<{ line: number; column: number; matched: string }>>();
  for (const p of filePlaces(index, "references", wanted)) {
    const full = join(base, ...p.path.split("/"));
    if (!open.has(full)) byPath.set(full, [...(byPath.get(full) ?? []), p]);
  }
  for (const [full, places] of byPath) {
    const lines = splitLines((await readText(full)) ?? "");
    const uri = pathToFileURL(full).href;
    for (const p of places) {
      const start = utf16Column(lines[p.line] ?? "", p.column);
      out.push(location(uri, { line: p.line, start, end: start + p.matched.length }));
    }
  }
  out.sort((a, b) => a.uri.localeCompare(b.uri) || a.range.start.line - b.range.start.line || a.range.start.character - b.range.start.character);
  if (withDefinition) {
    // A plan item's line holds its key, which is listed already; an ADR's title line does not.
    const def = await citedDefinition(root, at);
    if (def && !out.some((l) => l.uri === def.uri && l.range.start.line === def.range.start.line)) out.unshift(def);
  }
  out.push(...(await talkLocations(root.dir, index, talkPlaces(index, "references", wanted))));
  if (at.kind === "ticket" && transcriptViews) out.push(...goneLocations(root.dir, index, at.key, (await root.record(at.key))?.cited ?? []));
  return out;
}

/** A session's view, kept while its transcript is unchanged. */
const views = new Map<string, { stamp: string; view: TranscriptView; lines: string[] }>();

/** The views of SESSIONS, from the transcripts in the index's folder, `places view` writing those that changed. */
async function viewsOf(dir: string, index: PlacesIndex | undefined, sessions: string[]): Promise<Map<string, { view: TranscriptView; lines: string[] }>> {
  const folder = index?.transcripts?.folder;
  const out = new Map<string, { view: TranscriptView; lines: string[] }>();
  if (!folder) return out;
  const stale: Array<{ session: string; stamp: string }> = [];
  for (const session of sessions) {
    const stamp = await stat(join(folder, `${session}.jsonl`)).then((s) => `${s.size}:${s.mtimeMs}`, () => "");
    const had = views.get(session);
    if (!stamp) continue;
    if (had?.stamp === stamp) out.set(session, had);
    else stale.push({ session, stamp });
  }
  if (stale.length) {
    const { out: json, error } = await run(["view", ...stale.map((s) => s.session)], dir, 60_000, undefined, "places");
    if (error) log(`places view failed in ${dir}: ${error}`);
    let read: Record<string, TranscriptView> = {};
    try {
      read = JSON.parse(json || "{}") as Record<string, TranscriptView>;
    } catch {
      log(`places view gave no JSON in ${dir}`);
    }
    for (const { session, stamp } of stale) {
      const view = read[session];
      if (!view) continue;
      const kept = { stamp, view, lines: splitLines(view.text) };
      views.set(session, kept);
      out.set(session, kept);
    }
  }
  return out;
}

/** PLACES in conversations, as locations in their transcripts' views; none for a client that cannot show them. */
async function talkLocations(dir: string, index: PlacesIndex | undefined, places: TalkPlace[]): Promise<Location[]> {
  if (!transcriptViews || !places.length) return [];
  const found = await viewsOf(dir, index, [...new Set(places.map((p) => p.session))]);
  const out: Location[] = [];
  for (const p of places) {
    const v = found.get(p.session);
    const at = v && viewPlace(v.view, v.lines, p);
    if (at) out.push(location(viewUri({ root: dir, session: p.session }), at));
  }
  return out;
}

/** A ticket's citations in sessions whose transcripts are gone, each at its quote in the view its record makes of them. */
function goneLocations(dir: string, index: PlacesIndex | undefined, key: string, cited: Parameters<typeof goneCitations>[1]): Location[] {
  const out: Location[] = [];
  const gone = goneCitations(index, cited);
  for (const session of new Set(gone.map((c) => c.session))) {
    const view = citedView(session, key, cited);
    const lines = splitLines(view.text);
    for (const c of gone.filter((x) => x.session === session)) {
      const at = citedPlace(view, lines, c, key);
      if (at) out.push(location(viewUri({ root: dir, session, cited: key }), at));
    }
  }
  return out;
}

/** The view a transcript's URI names, as text, with its messages' places; undefined when it cannot be made. */
async function viewAt(uri: string): Promise<TranscriptView | undefined> {
  const a = parseViewUri(uri);
  const root = a && (await rootIn(a.root));
  if (!a || !root) return undefined;
  if (a.cited) {
    const record = await root.record(a.cited);
    return record && citedView(a.session, a.cited, record.cited);
  }
  return (await viewsOf(a.root, await root.placesIndex(), [a.session])).get(a.session)?.view;
}

/** The text of a transcript's view, for VS Code's content provider. */
connection.onRequest("hitm/transcriptView", async ({ uri }: { uri: string }): Promise<string | null> => (await viewAt(uri))?.text ?? null);

/** The session and message a line of a transcript's view is in, which opening it shows in the panel. */
connection.onRequest("hitm/transcriptMessage", async ({ uri, line }: { uri: string; line: number }): Promise<{ session: string; message: string } | null> => {
  const a = parseViewUri(uri);
  const view = a && (await viewAt(uri));
  const message = view && messageAt(view, line);
  return a && message ? { session: a.session, message } : null;
});

/** What the panel asks of an ADR, a document item or a ticket it shows (P40): its definition, and when asked its references. */
interface RefRequest {
  folder: string;
  kind: "document" | "ticket";
  key: string;
  references: boolean;
}

/**
 * ADR 20261221-084954: Go to definition and Find references for a decision, a ticket
 * or a document item in the conversation panel, the same answers F12 and Shift+F12
 * give on it in a document.
 */
connection.onRequest("hitm/ref", async ({ folder, kind, key, references: all }: RefRequest): Promise<{ definition: Location | null; references: Location[] }> => {
  const root = await rootIn(folder);
  if (!root) return { definition: null, references: [] };
  let at: CitedAt | undefined;
  if (kind === "ticket") at = { kind: "ticket", key };
  else {
    const item = (await root.reader()).index.get(key);
    at = item && { kind: "document", item };
  }
  if (!at) return { definition: null, references: [] };
  return { definition: (await citedDefinition(root, at)) ?? null, references: all ? await citedReferences(root, at, true) : [] };
});

/**
 * ADR 20261221-084953: an ADR file has a lens on its title line counting the places
 * in the project's code that cite it, which opens Find references; none when no code does.
 */
connection.onCodeLens(async ({ textDocument }) => {
  if (!referencesCommand || !textDocument.uri.startsWith("file:")) return [];
  const root = await rootFor(textDocument.uri);
  if (!root) return [];
  const path = fileURLToPath(textDocument.uri);
  const item = (await root.reader()).index.items.find((i) => i.decision && i.path === path);
  if (!item) return [];
  const n = filePlaces(await root.placesIndex(), "references", (k) => k === item.key).filter((p) => !isMarkdownPath(p.path)).length;
  if (!n) return [];
  const at = range({ line: item.line - 1, start: 0, end: 0 });
  return [{ range: at, command: { title: codeLensTitle(n), command: referencesCommand, arguments: [textDocument.uri, item.line - 1, 0] } }];
});

documents.onDidChangeContent(({ document }) => void publish(document));

documents.onDidClose(({ document }) => {
  cache.delete(document.uri);
  refCache.delete(document.uri);
  commentCache.delete(document.uri);
  void connection.sendDiagnostics({ uri: document.uri, diagnostics: [] });
});

connection.onShutdown(async () => {
  commentReader.dispose();
  for (const project of projects.values()) (await project)?.dispose();
  for (const root of docRoots.values()) root.dispose();
});

documents.listen(connection);
connection.listen();
