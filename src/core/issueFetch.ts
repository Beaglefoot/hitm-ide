// Running `git`, `gh` and `glab` for GitHub and GitLab issues: which repository
// origin points at, which GitLab hosts glab is logged in to, and one issue's read.
// No model and no tokens; the gist is written after, by the summary model. Free of VS Code.

import { execFile, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  GITHUB_QUERY,
  githubFacts,
  gitlabChildPaths,
  gitlabChildren,
  gitlabFacts,
  gitlabPaths,
  issueContext,
  parseIssueKey,
  type Forge,
  type IssueContext,
  type IssueRead,
  withTotal,
} from "./issues.ts";
import { MAX_CHILDREN, type ChildrenFacts } from "./tickets.ts";

const run = (cmd: string, args: string[], cwd?: string): string => {
  try {
    return execFileSync(cmd, args, { cwd, encoding: "utf8", timeout: 3000, stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
};

/** Where glab keeps its settings, by the rules glab follows, plus macOS's own folder. */
function glabConfigFiles(): string[] {
  const env = process.env.GLAB_CONFIG_DIR;
  if (env) return [join(env, "config.yml")];
  const xdg = process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config");
  return [join(xdg, "glab-cli", "config.yml"), join(homedir(), "Library", "Application Support", "glab-cli", "config.yml")];
}

/** The host names under `hosts:` in glab's settings. */
export function glabConfigHosts(yaml: string): string[] {
  const out: string[] = [];
  let inHosts = false;
  let indent = -1;
  for (const line of yaml.split(/\r?\n/)) {
    if (/^hosts:\s*$/.test(line)) {
      inHosts = true;
      continue;
    }
    if (!inHosts || !line.trim() || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) break;
    const m = /^(\s+)([\w.-]+):\s*$/.exec(line);
    const depth = /^\s*/.exec(line)![0].length;
    if (indent < 0 && m) indent = depth;
    if (m && depth === indent) out.push(m[2].toLowerCase());
  }
  return out;
}

/** GitLab hosts glab holds a token for. The token itself is read only to see that it is there. */
function gitlabHosts(): string[] {
  const hosts = new Set<string>();
  for (const file of glabConfigFiles()) {
    try {
      for (const h of glabConfigHosts(readFileSync(file, "utf8"))) hosts.add(h);
    } catch {
      // No such file.
    }
  }
  return [...hosts].filter((h) => run("glab", ["config", "get", "token", "--host", h]).length > 0);
}

/** The issue context of a folder: its origin's repository and the hosts that can be read. */
export function readIssueContext(cwd: string): IssueContext {
  const remote = run("git", ["remote", "get-url", "origin"], cwd) || undefined;
  return issueContext(remote, gitlabHosts());
}

function exec(cmd: string, args: string[], cwd: string): Promise<{ stdout: string; stderr: string; failed: boolean }> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { cwd, encoding: "utf8", timeout: 30_000, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err && (err as NodeJS.ErrnoException).code === "ENOENT") return reject(new Error(`${cmd} is not installed`));
      resolve({ stdout, stderr, failed: Boolean(err) });
    });
  });
}

const firstLine = (text: string) => text.trim().split("\n").pop() || "failed";

async function readGithub(key: string, hosts: Record<string, Forge>, cwd: string): Promise<IssueRead> {
  const k = parseIssueKey(key)!;
  const [owner, name] = k.path.split("/");
  const r = await exec(
    "gh",
    ["api", "graphql", "--hostname", k.host, "-F", `owner=${owner}`, "-F", `name=${name}`, "-F", `number=${k.number}`, "-f", `query=${GITHUB_QUERY}`],
    cwd,
  );
  let out: unknown;
  try {
    out = JSON.parse(r.stdout);
  } catch {
    // gh exits 1 with the API's answer on stdout when the issue is missing; anything else is a failure.
    throw new Error(`gh: ${firstLine(r.stderr)}`);
  }
  return githubFacts(out as Record<string, unknown>, hosts);
}

async function glab(path: string, host: string, cwd: string): Promise<{ json?: unknown; notFound: boolean; error?: string }> {
  const r = await exec("glab", ["api", "--hostname", host, path], cwd);
  if (!r.failed) {
    try {
      return { json: JSON.parse(r.stdout), notFound: false };
    } catch {
      return { notFound: false, error: "glab gave no JSON" };
    }
  }
  const said = `${r.stdout}\n${r.stderr}`;
  return { notFound: /404/.test(said), error: `glab: ${firstLine(r.stderr || r.stdout)}` };
}

async function readGitlab(key: string, hosts: Record<string, Forge>, cwd: string): Promise<IssueRead> {
  const k = parseIssueKey(key)!;
  const paths = gitlabPaths(k);
  const item = await glab(paths.item, k.host, cwd);
  if (item.notFound) return { facts: { found: false }, body: "" };
  if (!item.json) throw new Error(item.error);
  // The lists beside it are extras: a failure to read them leaves them out.
  const list = async (path?: string) => {
    if (!path) return undefined;
    const r = await glab(path, k.host, cwd);
    return Array.isArray(r.json) ? (r.json as Record<string, unknown>[]) : undefined;
  };
  const [related, closing] = await Promise.all([list(paths.related), list(paths.closing)]);
  return gitlabFacts(k, { item: item.json as Record<string, unknown>, related, closing }, hosts);
}

/** Reads one GitHub or GitLab issue through its host's CLI. */
export function readIssue(key: string, ctx: IssueContext, cwd: string): Promise<IssueRead> {
  const k = parseIssueKey(key);
  if (!k) return Promise.reject(new Error(`${key} is not an issue`));
  const forge = ctx.hosts[k.host];
  if (!forge) return Promise.reject(new Error(`${k.host} is neither github.com nor a GitLab host glab is logged in to`));
  return forge === "github" ? readGithub(key, ctx.hosts, cwd) : readGitlab(key, ctx.hosts, cwd);
}

/** One page of a GitLab list, with the X-Total its headers give. */
async function glabList(path: string, host: string, cwd: string): Promise<{ items: Record<string, unknown>[]; total?: number }> {
  const r = await exec("glab", ["api", "--include", "--hostname", host, path], cwd);
  if (r.failed) throw new Error(`glab: ${firstLine(r.stderr || r.stdout)}`);
  let read;
  try {
    read = withTotal(r.stdout);
  } catch {
    throw new Error("glab gave no JSON");
  }
  if (!Array.isArray(read.json)) throw new Error("glab gave no list");
  return { items: read.json as Record<string, unknown>[], ...(read.total !== undefined ? { total: read.total } : {}) };
}

/** Lists a GitLab epic's issues and child epics through glab; no tokens. */
export async function readEpicChildren(key: string, ctx: IssueContext, cwd: string): Promise<ChildrenFacts> {
  const k = parseIssueKey(key);
  if (!k || k.sep !== "&") throw new Error(`${key} is not a GitLab epic`);
  if (ctx.hosts[k.host] !== "gitlab") throw new Error(`${k.host} is not a GitLab host glab is logged in to`);
  const paths = gitlabChildPaths(k, MAX_CHILDREN);
  const [issues, epics] = await Promise.all([glabList(paths.issues, k.host, cwd), glabList(paths.epics, k.host, cwd)]);
  return gitlabChildren({ issues, epics }, ctx.hosts);
}
