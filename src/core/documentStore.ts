// Finds and reads the project's Markdown files for document references: the
// files git tracks, or would (untracked but not ignored), else a walk of the
// folder. Keeps each file's items until the file changes, and watches the folder.
// Node only, no VS Code, so tests run it.

import { execFile } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import { readdirSync, watch, type FSWatcher } from "node:fs";
import { basename, dirname, join, relative, sep } from "node:path";
import { promisify } from "node:util";
import { decisionsSignature, mergeItems, parseMarkdown } from "./documents.ts";
import type { DocItem } from "./types.ts";

const run = promisify(execFile);

/** More files than this are not read: a repo that big wants the indexer (P38). */
export const MAX_FILES = 2000;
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
    return [...new Set(stdout.split("\0").filter(Boolean))].sort().slice(0, MAX_FILES);
  } catch {
    return (await walk(cwd)).sort().slice(0, MAX_FILES);
  }
}

async function walk(root: string): Promise<string[]> {
  const out: string[] = [];
  const visit = async (dir: string): Promise<void> => {
    if (out.length >= MAX_FILES) return;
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

/** A project's document items, read again only for files that changed. */
export class DocumentStore {
  readonly cwd: string;
  private readonly cache = new Map<string, Cached>();

  constructor(cwd: string) {
    this.cwd = cwd;
  }

  /** What the decision files said at the last read, for knowing when to write their index again. */
  decisions = "";

  /** Every file's items, merged: an item key two files define keeps the first file's. */
  async read(): Promise<DocItem[]> {
    const files = await markdownFiles(this.cwd);
    const all = await Promise.all(files.map((file) => this.readFile(file)));
    for (const file of [...this.cache.keys()]) if (!files.includes(file)) this.cache.delete(file);
    // Before merging, so a file repeating another's id still counts.
    this.decisions = decisionsSignature(all);
    return mergeItems(all);
  }

  private async readFile(file: string): Promise<DocItem[]> {
    const path = join(this.cwd, file);
    try {
      const s = await stat(path);
      if (!s.isFile() || s.size > MAX_SIZE) return [];
      const cached = this.cache.get(file);
      if (cached && cached.mtimeMs === s.mtimeMs && cached.size === s.size) return cached.items;
      const items = parseMarkdown(file, path, await readFile(path, "utf8"));
      this.cache.set(file, { mtimeMs: s.mtimeMs, size: s.size, items });
      return items;
    } catch {
      return [];
    }
  }
}

/**
 * Calls back, a moment after the last change, when a Markdown file under the
 * folder changes, appears or goes. Returns a function that stops watching.
 */
export function watchMarkdown(cwd: string, onChange: () => void, delay = 300): () => void {
  return watchFiles(cwd, onChange, (file) => MARKDOWN.test(file), delay);
}

/**
 * Calls back, a moment after the last change, when a file under the folder that
 * WANTED accepts (its path in the folder) changes, appears or goes; never for one
 * in `.git` or `node_modules`. Returns a function that stops watching.
 */
export function watchFiles(cwd: string, onChange: () => void, wanted: (file: string) => boolean, delay = 300): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let watcher: FSWatcher | undefined;
  try {
    watcher = watch(cwd, { recursive: true }, (_event, name) => {
      const file = String(name ?? "");
      if (file && !wanted(file)) return;
      if (/(^|[\\/])(\.git|node_modules)[\\/]/.test(file)) return;
      clearTimeout(timer);
      timer = setTimeout(onChange, delay);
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
