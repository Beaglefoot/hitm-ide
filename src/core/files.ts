// Decides which names in a reply are files in the project, so only those become links.

import { execFile } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { fileCompletions, type Completion } from "./complete.ts";

const run = promisify(execFile);
const LIST_TTL_MS = 10_000;

const isFile = (path: string) => existsSync(path) && statSync(path).isFile();
const isDir = (path: string) => existsSync(path) && statSync(path).isDirectory();
/** A folder's name as the page links it: with a trailing slash, which tells it from a file. */
const asFolder = (name: string) => (name.endsWith("/") ? name : `${name}/`);

/** Resolves names against one project folder, with its git file list cached briefly. */
export class FileResolver {
  private readonly cwd: string;
  private list?: { at: number; files: Promise<string[]> };

  constructor(cwd: string) {
    this.cwd = cwd;
  }

  /** The project's files, tracked and untracked but not ignored; empty outside git. */
  private files(): Promise<string[]> {
    if (!this.list || Date.now() - this.list.at > LIST_TTL_MS) {
      const files = run("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
        cwd: this.cwd,
        maxBuffer: 64 * 1024 * 1024,
        timeout: 5000,
      }).then(
        ({ stdout }) => stdout.split("\n").filter(Boolean),
        () => [] as string[],
      );
      this.list = { at: Date.now(), files };
    }
    return this.list.files;
  }

  /**
   * The path to open for a name, or null. A path with a folder must exist as
   * written; a bare name matches the project root, else exactly one file of
   * that name anywhere in the project. A folder, such as one an `@` mention names,
   * resolves only as written, and comes back ending in `/`.
   */
  async resolve(name: string): Promise<string | null> {
    if (name.startsWith("~/")) {
      const full = join(homedir(), name.slice(2));
      return isFile(full) ? name : isDir(full) ? asFolder(name) : null;
    }
    if (isAbsolute(name)) return isFile(name) ? name : isDir(name) ? asFolder(name) : null;
    if (isFile(join(this.cwd, name))) return name;
    if (isDir(join(this.cwd, name))) return asFolder(name);
    if (name.includes("/")) {
      const matches = (await this.files()).filter((f) => f === name || f.endsWith(`/${name}`));
      return matches.length === 1 ? matches[0] : null;
    }
    const matches = (await this.files()).filter((f) => basename(f) === name);
    return matches.length === 1 ? matches[0] : null;
  }

  /** Files and folders for `@` in the composer, best match first. */
  async complete(query: string): Promise<Completion[]> {
    return fileCompletions(await this.files(), query);
  }

  async resolveAll(names: string[]): Promise<Record<string, string | null>> {
    const found: Record<string, string | null> = {};
    await Promise.all(names.map(async (n) => (found[n] = await this.resolve(n))));
    return found;
  }
}

/**
 * The repository folder of Source Control's commit message box, from its
 * document's URI: `vscode-scm:git/scm0/input?rootUri=file%3A%2F%2F%2Fp`. The
 * query may come encoded twice. Undefined for any other URI.
 */
export function scmInputFolder(uri: string): string | undefined {
  if (!uri.startsWith("vscode-scm:")) return undefined;
  const query = uri.slice(uri.indexOf("?") + 1);
  for (const part of uri.includes("?") ? query.split("&") : []) {
    if (!part.startsWith("rootUri=")) continue;
    let value = part.slice("rootUri=".length);
    for (let i = 0; i < 3 && !value.startsWith("file:"); i++) value = decodeURIComponent(value);
    if (!value.startsWith("file:")) return undefined;
    try {
      return fileURLToPath(value);
    } catch {
      return undefined;
    }
  }
  return undefined;
}
