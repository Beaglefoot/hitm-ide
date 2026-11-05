// Decides which names in a reply are files in the project, so only those become links.

import { execFile } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, isAbsolute, join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const LIST_TTL_MS = 10_000;

const isFile = (path: string) => existsSync(path) && statSync(path).isFile();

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
   * that name anywhere in the project.
   */
  async resolve(name: string): Promise<string | null> {
    if (name.startsWith("~/")) return isFile(join(homedir(), name.slice(2))) ? name : null;
    if (isAbsolute(name)) return isFile(name) ? name : null;
    if (isFile(join(this.cwd, name))) return name;
    if (name.includes("/")) {
      const matches = (await this.files()).filter((f) => f === name || f.endsWith(`/${name}`));
      return matches.length === 1 ? matches[0] : null;
    }
    const matches = (await this.files()).filter((f) => basename(f) === name);
    return matches.length === 1 ? matches[0] : null;
  }

  async resolveAll(names: string[]): Promise<Record<string, string | null>> {
    const found: Record<string, string | null> = {};
    await Promise.all(names.map(async (n) => (found[n] = await this.resolve(n))));
    return found;
  }
}
