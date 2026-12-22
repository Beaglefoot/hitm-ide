// Finds and reads the project's Markdown files for document references: the
// files git tracks, or would (untracked but not ignored), else a walk of the
// folder. Keeps each file's items until the file changes, in memory and in
// .claude/hitm/documents.json, so a window opening again reads only what changed
// since (P77). Watches the folder. Node only, no VS Code, so tests run it.

import { execFile } from "node:child_process";
import { appendFile, mkdir, readdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { readdirSync, watch, type FSWatcher } from "node:fs";
import { basename, dirname, join, relative, sep } from "node:path";
import { promisify } from "node:util";
import { decisionsSignature, mergeItems, parseMarkdown } from "./documents.ts";
import type { DocItem } from "./types.ts";

const run = promisify(execFile);

/** Bigger files are generated or data, not documents someone cites. */
export const MAX_SIZE = 512 * 1024;
const MARKDOWN = /\.(?:md|markdown)$/i;
/** Folders a walk skips when the project is not a git repository. */
const SKIP = new Set(["node_modules", "dist", "build", "out", "target", "vendor"]);

/** The project's Markdown files, relative to it, in a stable order. */
export async function markdownFiles(cwd: string): Promise<string[]> {
  try {
    const { stdout } = await run("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "*.md", "*.markdown"], {
      cwd,
      maxBuffer: 32 * 1024 * 1024,
      timeout: 10_000,
    });
    return [...new Set(stdout.split("\0").filter(Boolean))].sort();
  } catch {
    return (await walk(cwd)).sort();
  }
}

async function walk(root: string): Promise<string[]> {
  const out: string[] = [];
  const visit = async (dir: string): Promise<void> => {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name.startsWith(".") || SKIP.has(e.name)) continue;
      const full = join(dir, e.name);
      if (e.isDirectory()) await visit(full);
      else if (e.isFile() && MARKDOWN.test(e.name)) out.push(relative(root, full).split(sep).join("/"));
    }
  };
  await visit(root);
  return out;
}

interface Cached {
  mtimeMs: number;
  size: number;
  items: DocItem[];
}

/** Where the items are kept between runs, beside the index (ADR 20261221-090252). */
export const CACHE_FILE = ".claude/hitm/documents.json";
/** Bumped when what a file's items hold changes shape, so an older cache is read again. */
const CACHE_VERSION = 1;

interface CacheFile {
  version: number;
  /** The project the items' full paths are in: a cache from another place is not used. */
  root: string;
  files: Record<string, Cached>;
}

/** A project's document items, read again only for files that changed. */
export class DocumentStore {
  readonly cwd: string;
  private readonly cache = new Map<string, Cached>();
  /** The cache file, or undefined to keep the items in memory only. */
  private readonly cacheFile?: string;
  /** Whether the cache on disk has been read, and whether memory now holds more than it. */
  private loaded = false;
  private dirty = false;
  /** The files the watcher named since the last read, and whether a change came unnamed. */
  private named?: Set<string>;
  private unnamed = false;

  /** CACHE is where to keep the items between runs, relative to CWD; false keeps them in memory only. */
  constructor(cwd: string, cache: string | false = CACHE_FILE) {
    this.cwd = cwd;
    if (cache) this.cacheFile = join(cwd, cache);
  }

  /** What the decision files said at the last read, for knowing when to write their index again. */
  decisions = "";

  /**
   * Says which files changed, as the watcher names them, so the next read looks at
   * those and at files it has not seen, and trusts what it holds of the rest; at a
   * repository's scale that spares a look at every file per change. Undefined when
   * the watcher could not say. A read nothing was said before looks at every file.
   */
  changed(files?: Iterable<string>): void {
    if (!files) this.unnamed = true;
    else for (const f of files) (this.named ??= new Set()).add(f.split(sep).join("/"));
  }

  /** Every file's items, merged: an item key two files define keeps the first file's. */
  async read(): Promise<DocItem[]> {
    if (!this.loaded) await this.load();
    // ADR 20261208-160140: every Markdown file git lists, however many; a window reads only what changed since the cache.
    const files = await markdownFiles(this.cwd);
    const named = this.unnamed ? undefined : this.named;
    this.named = undefined;
    this.unnamed = false;
    const all = await Promise.all(files.map((file) => this.readFile(file, !named || named.has(file))));
    const listed = new Set(files);
    for (const file of [...this.cache.keys()]) {
      if (listed.has(file)) continue;
      this.cache.delete(file);
      this.dirty = true;
    }
    if (this.dirty) await this.save();
    // Before merging, so a file repeating another's id still counts.
    this.decisions = decisionsSignature(all);
    return mergeItems(all);
  }

  /** A file's items: from memory unless LOOK says it may have changed, then read again if it did. */
  private async readFile(file: string, look: boolean): Promise<DocItem[]> {
    const cached = this.cache.get(file);
    if (cached && !look) return cached.items;
    const path = join(this.cwd, file);
    try {
      const s = await stat(path);
      if (cached && cached.mtimeMs === s.mtimeMs && cached.size === s.size) return cached.items;
      const items = s.isFile() && s.size <= MAX_SIZE ? parseMarkdown(file, path, await readFile(path, "utf8")) : [];
      this.cache.set(file, { mtimeMs: s.mtimeMs, size: s.size, items });
      this.dirty = true;
      return items;
    } catch {
      if (this.cache.delete(file)) this.dirty = true;
      return [];
    }
  }

  /** Takes in what the cache file holds, if it is this project's and of this version. */
  private async load(): Promise<void> {
    this.loaded = true;
    if (!this.cacheFile) return;
    try {
      const data = JSON.parse(await readFile(this.cacheFile, "utf8")) as CacheFile;
      if (data.version !== CACHE_VERSION || data.root !== this.cwd || typeof data.files !== "object") return;
      for (const [file, c] of Object.entries(data.files)) if (Array.isArray(c?.items)) this.cache.set(file, c);
    } catch {
      // None yet, or unreadable: every file is read.
    }
  }

  /**
   * Writes the cache file whole, through a file beside it renamed over it, so the
   * extension and the terms server, which both keep it, never read half of one.
   */
  private async save(): Promise<void> {
    this.dirty = false;
    if (!this.cacheFile) return;
    const data: CacheFile = { version: CACHE_VERSION, root: this.cwd, files: Object.fromEntries(this.cache) };
    const tmp = `${this.cacheFile}.${process.pid}.tmp`;
    try {
      await mkdir(dirname(this.cacheFile), { recursive: true });
      await writeFile(tmp, JSON.stringify(data));
      await rename(tmp, this.cacheFile);
      await excludeFromGit(this.cwd, CACHE_FILE);
    } catch {
      // A folder that cannot be written: the items stay in memory.
    }
  }
}

/** Folders whose .git/info/exclude already names the file, so git is asked once per process. */
const excluded = new Set<string>();

/**
 * Adds FILE (relative to CWD) to this clone's .git/info/exclude, as `places` does for
 * its index: the cache is the user's own, never the team's.
 */
async function excludeFromGit(cwd: string, file: string): Promise<void> {
  if (excluded.has(cwd)) return;
  excluded.add(cwd);
  try {
    const { stdout } = await run("git", ["rev-parse", "--path-format=absolute", "--git-common-dir", "--show-prefix"], { cwd, timeout: 10_000 });
    const [common, prefix = ""] = stdout.split("\n");
    if (!common) return;
    const line = `/${prefix}${file}`;
    const exclude = join(common, "info", "exclude");
    const text = await readFile(exclude, "utf8").catch(() => "");
    if (text.split(/\r?\n/).includes(line)) return;
    await mkdir(dirname(exclude), { recursive: true });
    await appendFile(exclude, `${text && !text.endsWith("\n") ? "\n" : ""}${line}\n`);
  } catch {
    // Not a git repository: nothing to keep it out of.
  }
}

/**
 * Calls back, a moment after the last change, when a Markdown file under the
 * folder changes, appears or goes, with the files that did (relative to the
 * folder), or undefined when the watcher did not name one. Returns a function
 * that stops watching.
 */
export function watchMarkdown(cwd: string, onChange: (files?: Set<string>) => void, delay = 300): () => void {
  return watchFiles(cwd, onChange, (file) => MARKDOWN.test(file), delay);
}

/**
 * Calls back, a moment after the last change, when a file under the folder that
 * WANTED accepts (its path in the folder) changes, appears or goes; never for one
 * in `.git` or `node_modules`. The callback gets the files that changed, with `/`
 * between folders, or undefined when the watcher did not name one. Returns a
 * function that stops watching.
 */
export function watchFiles(cwd: string, onChange: (files?: Set<string>) => void, wanted: (file: string) => boolean, delay = 300): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let watcher: FSWatcher | undefined;
  /** What changed since the last call back; undefined once a change came unnamed. */
  let files: Set<string> | undefined = new Set();
  try {
    watcher = watch(cwd, { recursive: true }, (_event, name) => {
      const file = String(name ?? "");
      if (file && !wanted(file)) return;
      if (/(^|[\\/])(\.git|node_modules)[\\/]/.test(file)) return;
      if (!file) files = undefined;
      else files?.add(file.split(sep).join("/"));
      clearTimeout(timer);
      timer = setTimeout(() => {
        const named = files;
        files = new Set();
        onChange(named);
      }, delay);
    });
    watcher.on("error", () => watcher?.close());
  } catch {
    // No recursive watching here: items are read when the panel opens.
  }
  return () => {
    clearTimeout(timer);
    watcher?.close();
  };
}

/**
 * An ADR's file from a path that ends in its id alone (docs/decisions/20261106-163402),
 * as a card links an ADR the page has not read yet: the Markdown file in that folder
 * whose name starts with the id. Undefined for any other path, or when none does.
 */
export function adrFile(path: string): string | undefined {
  const id = basename(path);
  if (!/^\d{8}-\d{6}$/.test(id)) return undefined;
  try {
    const name = readdirSync(dirname(path))
      .filter((n) => n.startsWith(id) && !/\d/.test(n[id.length] ?? "") && /\.md$/i.test(n))
      .sort()[0];
    return name ? join(dirname(path), name) : undefined;
  } catch {
    return undefined;
  }
}
