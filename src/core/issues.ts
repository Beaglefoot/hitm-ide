// GitHub and GitLab issues as tickets. The workspace's origin remote names the
// repository a bare #123 means; github.com is read through `gh`, a GitLab host
// `glab` is logged in to through `glab`. A record's key names the host, so it
// reads the same in every form it was cited by: github.com/owner/repo#123,
// gitlab.example.com/group/project!45 for a merge request, …/group&6 for an epic.
// This file turns references into keys and the CLIs' JSON into a read of the
// ticket. Free of VS Code and Node, so the page and tests can use it.

import type { ChildrenFacts, LinkedTicket, TicketFacts } from "./tickets.ts";

export type Forge = "github" | "gitlab";

export interface IssueRepo {
  host: string;
  /** owner/repo on GitHub; group/subgroup/project on GitLab. */
  path: string;
  forge: Forge;
}

export interface IssueContext {
  /** The repository origin points at, when its host is one of `hosts`. */
  origin?: IssueRepo;
  /** Hosts a reference may name: github.com, and the GitLab hosts glab is logged in to. */
  hosts: Record<string, Forge>;
}

/** host/path, then # for an issue (or a GitHub pull request), ! for a merge request, & for an epic. */
export const ISSUE_KEY = /^([a-z0-9-]+(?:\.[a-z0-9-]+)+)\/((?:[\w.-]+\/)*[\w.-]+)([#!&])(\d{1,9})$/;

export interface IssueKey {
  host: string;
  path: string;
  sep: "#" | "!" | "&";
  number: number;
  forge: Forge;
}

export function parseIssueKey(key: string): IssueKey | undefined {
  const m = ISSUE_KEY.exec(key);
  if (!m) return undefined;
  return { host: m[1], path: m[2], sep: m[3] as IssueKey["sep"], number: Number(m[4]), forge: m[1] === "github.com" ? "github" : "gitlab" };
}

export const isIssueKey = (key: string) => ISSUE_KEY.test(key);

/** Where an origin URL points: git@host:path.git, ssh://git@host:22/path, https://host/path.git. */
export function parseRemote(url: string): { host: string; path: string } | undefined {
  const u = url.trim();
  const full = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/]+@)?([\w.-]+)(?::\d+)?\/(.+?)(?:\.git)?\/?$/i.exec(u);
  if (full) return { host: full[1].toLowerCase(), path: full[2] };
  const scp = /^(?:[^@\s/]+@)?([\w.-]+):(.+?)(?:\.git)?\/?$/.exec(u);
  return scp ? { host: scp[1].toLowerCase(), path: scp[2].replace(/^\/+/, "") } : undefined;
}

/** The context for an origin URL, given the GitLab hosts glab is logged in to. */
export function issueContext(remote: string | undefined, gitlabHosts: string[]): IssueContext {
  const hosts: Record<string, Forge> = { "github.com": "github" };
  for (const h of gitlabHosts) if (h !== "github.com") hosts[h.toLowerCase()] = "gitlab";
  const where = remote ? parseRemote(remote) : undefined;
  const forge = where && hosts[where.host];
  return { hosts, ...(where && forge ? { origin: { ...where, forge } } : {}) };
}

// --- references --------------------------------------------------------------------

/** group/project#12 or owner/repo#12; group/project!12 on GitLab. The path is checked after. */
export const QUALIFIED_ISSUE = String.raw`(?:[\w.-]+\/)+[\w.-]+[#!]\d{1,7}`;
/** #12, or !12 on GitLab: the origin repository's. */
export const BARE_ISSUE = String.raw`[#!]\d{1,7}`;
/** A web link to an issue, pull or merge request, work item or epic. */
export const ISSUE_URL = String.raw`https?:\/\/[\w.-]+(?::\d+)?\/(?:[\w.-]+\/)+(?:issues|pull|merge_requests|work_items|epics)\/\d{1,9}`;

/** The key a written reference names, or undefined when it names nothing known. */
export function issueRef(raw: string, ctx: IssueContext | undefined): { key: string; bare: boolean } | undefined {
  const origin = ctx?.origin;
  if (/^https?:\/\//.test(raw)) {
    const key = ctx && keyFromUrl(raw, ctx.hosts);
    return key ? { key, bare: false } : undefined;
  }
  if (!origin) return undefined;
  const m = /^(?:(.+))?([#!])(\d+)$/.exec(raw);
  if (!m) return undefined;
  const [, path, sep, n] = m;
  if (sep === "!" && origin.forge !== "gitlab") return undefined;
  // GitHub repositories are owner/repo; GitLab nests groups.
  if (path && origin.forge === "github" && path.split("/").length !== 2) return undefined;
  return { key: `${origin.host}/${path ?? origin.path}${sep}${Number(n)}`, bare: !path };
}

/** github.com/o/r/issues/12 or /pull/12; host/g/p/-/issues/12, /-/merge_requests/12, /-/work_items/12; host/groups/g/-/epics/6. */
export function keyFromUrl(url: string, hosts: Record<string, Forge>): string | undefined {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return undefined;
  }
  const host = u.hostname.toLowerCase();
  const forge = hosts[host];
  if (!forge) return undefined;
  const segs = u.pathname.split("/").filter(Boolean);
  if (forge === "github") {
    if (segs.length < 4 || !/^(issues|pull)$/.test(segs[2]) || !/^\d+$/.test(segs[3])) return undefined;
    return `${host}/${segs[0]}/${segs[1]}#${Number(segs[3])}`;
  }
  const dash = segs.indexOf("-");
  if (dash < 1 || segs.length < dash + 3 || !/^\d+$/.test(segs[dash + 2])) return undefined;
  const n = Number(segs[dash + 2]);
  const what = segs[dash + 1];
  if (what === "epics" && segs[0] === "groups") return `${host}/${segs.slice(1, dash).join("/")}&${n}`;
  const path = segs.slice(0, dash).join("/");
  if (what === "issues" || what === "work_items") return `${host}/${path}#${n}`;
  if (what === "merge_requests") return `${host}/${path}!${n}`;
  return undefined;
}

/** The web page of an issue key, for Open before it was ever fetched. */
export function issueUrl(key: string): string | undefined {
  const k = parseIssueKey(key);
  if (!k) return undefined;
  if (k.forge === "github") return `https://${k.host}/${k.path}/issues/${k.number}`;
  if (k.sep === "&") return `https://${k.host}/groups/${k.path}/-/epics/${k.number}`;
  return `https://${k.host}/${k.path}/-/${k.sep === "!" ? "merge_requests" : "issues"}/${k.number}`;
}

/** How a key is shown: #12 in the origin repository, group/project#12 on its host, else in full. */
export function shortKey(key: string, ctx: IssueContext | undefined): string {
  const origin = ctx?.origin;
  if (!origin || !isIssueKey(key)) return key;
  const repo = `${origin.host}/${origin.path}`;
  if (key.startsWith(repo) && /^[#!]\d+$/.test(key.slice(repo.length))) return key.slice(repo.length);
  if (key.startsWith(`${origin.host}/`)) return key.slice(origin.host.length + 1);
  return key;
}

// --- reading the CLIs' answers -----------------------------------------------------

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** One GraphQL query reads an issue or a pull request: the two share their numbers. */
export const GITHUB_QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    issueOrPullRequest(number: $number) {
      __typename
      ... on Issue {
        title state stateReason url body issueType { name }
        parent { url title state stateReason }
        subIssues(first: 50) { nodes { url title state stateReason } }
        closedByPullRequestsReferences(first: 20) { nodes { url title state isDraft } }
      }
      ... on PullRequest {
        title state isDraft url body
        closingIssuesReferences(first: 20) { nodes { url title state stateReason } }
      }
    }
  }
}`;

const githubIssueStatus = (n: Json) =>
  n.state === "OPEN" ? "Open" : n.stateReason === "NOT_PLANNED" ? "Closed as not planned" : n.stateReason === "DUPLICATE" ? "Closed as duplicate" : "Closed";
const githubPullStatus = (n: Json) => (n.state === "MERGED" ? "Merged" : n.state === "CLOSED" ? "Closed" : n.isDraft ? "Draft" : "Open");

/** What a read gives besides the facts: the body, for the summary model to write a gist from. */
export interface IssueRead {
  facts: TicketFacts;
  body: string;
}

/** Reads `gh api graphql` output with GITHUB_QUERY; NOT_FOUND means there is no such issue. */
export function githubFacts(out: Json, hosts: Record<string, Forge>): IssueRead {
  const item = out?.data?.repository?.issueOrPullRequest;
  if (!item) {
    if ((out?.errors ?? []).some((e: Json) => e.type === "NOT_FOUND")) return { facts: { found: false }, body: "" };
    throw new Error((out?.errors ?? []).map((e: Json) => e.message).join("; ") || "gh gave no answer");
  }
  const links: LinkedTicket[] = [];
  const link = (n: Json | null | undefined, kind: string, inverse: string, issueType: string, status: (n: Json) => string) => {
    const key = n?.url && keyFromUrl(n.url, hosts);
    if (key) links.push({ kind, inverse, key, title: n.title, status: status(n), issueType });
  };
  if (item.__typename === "PullRequest") {
    for (const n of item.closingIssuesReferences?.nodes ?? []) link(n, "closes", "closed by", "Issue", githubIssueStatus);
    return { facts: { found: true, title: item.title, status: githubPullStatus(item), type: "Pull request", url: item.url, links }, body: item.body ?? "" };
  }
  link(item.parent, "parent", "sub-issue", "Issue", githubIssueStatus);
  for (const n of item.subIssues?.nodes ?? []) link(n, "sub-issue", "parent", "Issue", githubIssueStatus);
  for (const n of item.closedByPullRequestsReferences?.nodes ?? []) link(n, "closed by", "closes", "Pull request", githubPullStatus);
  return {
    facts: { found: true, title: item.title, status: githubIssueStatus(item), type: item.issueType?.name ?? "Issue", url: item.url, links },
    body: item.body ?? "",
  };
}

const gitlabStatus = (n: Json) =>
  n.state === "merged" ? "Merged" : n.state === "closed" ? "Closed" : n.state === "locked" ? "Locked" : n.draft || n.work_in_progress ? "Draft" : "Open";
const capitalised = (s: string | undefined, or: string) => (s ? s[0].toUpperCase() + s.slice(1).replace(/_/g, " ") : or);

/** What the GitLab REST API returned for one key: the item, and the lists read beside it. */
export interface GitlabAnswer {
  item: Json;
  /** An issue's related issues (`/links`). */
  related?: Json[];
  /** The merge requests that close an issue (`/closed_by`), or the issues a merge request closes (`/closes_issues`). */
  closing?: Json[];
}

const RELATED: Record<string, [string, string]> = {
  relates_to: ["relates to", "relates to"],
  blocks: ["blocks", "is blocked by"],
  is_blocked_by: ["is blocked by", "blocks"],
};

export function gitlabFacts(key: IssueKey, a: GitlabAnswer, hosts: Record<string, Forge>): IssueRead {
  const { item } = a;
  const links: LinkedTicket[] = [];
  const link = (n: Json, kind: string, inverse: string, issueType: string) => {
    const k = n?.web_url && keyFromUrl(n.web_url, hosts);
    if (k) links.push({ kind, inverse, key: k, title: n.title, status: gitlabStatus(n), issueType });
  };
  const body = item.description ?? "";
  if (key.sep === "!") {
    for (const n of a.closing ?? []) link(n, "closes", "closed by", capitalised(n.issue_type, "Issue"));
    return { facts: { found: true, title: item.title, status: gitlabStatus(item), type: "Merge request", url: item.web_url, links }, body };
  }
  if (key.sep === "&") {
    return { facts: { found: true, title: item.title, status: gitlabStatus(item), type: "Epic", url: item.web_url, links }, body };
  }
  const epic = item.epic;
  // The epic's url is the group's path: /groups/g/sub/-/epics/6.
  const group = typeof epic?.url === "string" ? /\/groups\/(.+?)\/-\/epics\//.exec(epic.url)?.[1] : undefined;
  if (epic?.iid && group) {
    links.push({ kind: "parent", inverse: "child", key: `${key.host}/${group}&${epic.iid}`, title: epic.title, status: gitlabStatus(epic), issueType: "Epic" });
  }
  for (const n of a.related ?? []) {
    const [kind, inverse] = RELATED[n.link_type] ?? ["relates to", "relates to"];
    link(n, kind, inverse, capitalised(n.issue_type, "Issue"));
  }
  for (const n of a.closing ?? []) link(n, "closed by", "closes", "Merge request");
  return { facts: { found: true, title: item.title, status: gitlabStatus(item), type: capitalised(item.issue_type, "Issue"), url: item.web_url, links }, body };
}

/** The REST paths to read for a GitLab key: the item first, then the lists beside it. */
export function gitlabPaths(k: IssueKey): { item: string; related?: string; closing?: string } {
  const id = encodeURIComponent(k.path);
  if (k.sep === "&") return { item: `groups/${id}/epics/${k.number}` };
  if (k.sep === "!") {
    const base = `projects/${id}/merge_requests/${k.number}`;
    return { item: base, closing: `${base}/closes_issues` };
  }
  const base = `projects/${id}/issues/${k.number}`;
  return { item: base, related: `${base}/links`, closing: `${base}/closed_by` };
}

/** The REST paths of a GitLab epic's children: its issues and its child epics, one page each. */
export function gitlabChildPaths(k: IssueKey, perPage: number): { issues: string; epics: string } {
  const base = `groups/${encodeURIComponent(k.path)}/epics/${k.number}`;
  return { issues: `${base}/issues?per_page=${perPage}`, epics: `${base}/epics?per_page=${perPage}` };
}

/** A REST answer read with `--include`: its headers' X-Total, when given, and the JSON body. */
export function withTotal(out: string): { json: unknown; total?: number } {
  const text = out.replace(/\r\n/g, "\n");
  const at = text.search(/\n\n/);
  const head = at >= 0 && /^HTTP\//.test(text) ? text.slice(0, at) : "";
  const body = head ? text.slice(at + 2) : text;
  const total = /^x-total:\s*(\d+)/im.exec(head)?.[1];
  return { json: JSON.parse(body), ...(total ? { total: Number(total) } : {}) };
}

/** A GitLab epic's children from its two lists: issues first, then child epics. */
export function gitlabChildren(
  lists: { issues: { items: Json[]; total?: number }; epics: { items: Json[]; total?: number } },
  hosts: Record<string, Forge>,
): ChildrenFacts {
  const children: LinkedTicket[] = [];
  const add = (n: Json, issueType: string) => {
    const key = n?.web_url && keyFromUrl(n.web_url, hosts);
    if (key) children.push({ kind: "child", inverse: "parent", key, title: n.title, status: gitlabStatus(n), issueType });
  };
  for (const n of lists.issues.items) add(n, capitalised(n.issue_type, "Issue"));
  for (const n of lists.epics.items) add(n, "Epic");
  const counted = (l: { items: Json[]; total?: number }) => l.total ?? l.items.length;
  const total = counted(lists.issues) + counted(lists.epics);
  return { children, ...(total > children.length ? { total } : {}) };
}
