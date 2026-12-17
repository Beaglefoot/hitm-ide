// Ticket records: what we know about each ticket a conversation cites, kept as one
// markdown file per ticket in the project's .claude/tickets/. A record holds the
// tracker's fields, each with when and where it was learned; a short gist; the
// tracker's links; and where the key was cited. A ticket never fetched itself but
// seen as another's link is a stub: fields from that neighbour, no links of its own.
// Free of VS Code and Node, so the page and tests can use it.

import { isIssueKey, issueUrl } from "./issues.ts";
import type { TicketCard, TicketField } from "./types.ts";

/** A field and where it came from: "fetch", "claude" (Claude's own tracker call), or the neighbour's key. */
export type Sourced = TicketField;

/** A link as seen from the ticket that holds it: "blocks PLT-130", "parent PLT-100". */
export interface TicketLink {
  kind: string;
  key: string;
}

/** A place the key was cited: a message or reply in a session, M4 for the user's message 4. */
export interface Citation {
  at: string;
  session: string;
  entry: string;
  n?: number;
  /** Set when it was cited in side discussion S<side>. */
  side?: number;
  quote: string;
}

export interface TicketRecord {
  key: string;
  url?: string;
  title?: Sourced;
  status?: Sourced;
  type?: Sourced;
  /** When the ticket itself was last fetched; a stub has none. */
  fetched?: string;
  /** The tracker said there is no such ticket. */
  missing?: boolean;
  gist?: string;
  links: TicketLink[];
  /** An epic's children, as last listed on request; a fetch of the epic leaves them alone. */
  children?: string[];
  /** When the children were listed. */
  childrenListed?: string;
  /** How many children the tracker has, when it is more than were listed. */
  childrenTotal?: number;
  cited: Citation[];
}

/** A ticket linked from the one being read, with what the tracker says about it. */
export interface LinkedTicket {
  kind: string;
  /** The link as seen from the other ticket: "is blocked by" for "blocks". */
  inverse?: string;
  key: string;
  title?: string;
  status?: string;
  issueType?: string;
}

/** What one read of the tracker tells about a ticket. */
export interface TicketFacts {
  found: boolean;
  title?: string;
  status?: string;
  type?: string;
  url?: string;
  gist?: string;
  links?: LinkedTicket[];
}

const MAX_CITATIONS = 50;
/** Children listed at most; the tracker's count says how many more there are. */
export const MAX_CHILDREN = 100;
/** Children a card or a graph box shows before folding the rest. */
export const SHOWN_CHILDREN = 8;
const FIELDS = ["title", "status", "type"] as const;
type Field = (typeof FIELDS)[number];

/** A tracker's key: PLT-123. */
export const KEY = /^[A-Z][A-Z0-9]{1,9}-\d{1,7}$/;

/** A tracker's key, or a GitHub or GitLab one: github.com/owner/repo#12. */
export const isTicketKey = (key: string) => KEY.test(key) || isIssueKey(key);

/**
 * Where Open goes: an issue's own page; for a tracker's ticket, hitm.ticketUrl with
 * the key in it, else the page the tracker gave.
 */
export function ticketLink(key: string, ticketUrl: string, known?: string): string | undefined {
  if (isIssueKey(key)) return known ?? issueUrl(key);
  return ticketUrl ? ticketUrl.replace("{key}", encodeURIComponent(key)) : known;
}

/** The record's file name: a key's slashes become "+", which no host or repository name holds. */
export const recordFile = (key: string) => `${key.replace(/\//g, "+")}.md`;

/** The key a record's file name stands for, or undefined when it is not one. */
export function keyOfFile(name: string): string | undefined {
  if (!name.endsWith(".md")) return undefined;
  const key = name.slice(0, -3).replace(/\+/g, "/");
  return isTicketKey(key) ? key : undefined;
}

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

// --- the file ------------------------------------------------------------------------

function quoted(text: string): string {
  return JSON.stringify(oneLine(text));
}

function unquote(text: string): string {
  const t = text.trim();
  if (t.startsWith('"')) {
    try {
      return String(JSON.parse(t));
    } catch {
      return t.slice(1, -1);
    }
  }
  return t;
}

/** The record as markdown with front matter: readable, and editable by hand. */
export function formatRecord(r: TicketRecord): string {
  const head = [`key: ${r.key}`];
  if (r.url) head.push(`url: ${quoted(r.url)}`);
  for (const f of FIELDS) {
    const s = r[f];
    if (!s) continue;
    head.push(`${f}: ${quoted(s.value)}`, `${f}_as_of: ${s.at} via ${s.via}`);
  }
  if (r.fetched) head.push(`fetched: ${r.fetched}`);
  if (r.missing) head.push(`missing: true`);
  const body: string[] = [];
  if (r.gist) body.push(oneLine(r.gist), "");
  if (r.childrenListed) head.push(`children_listed: ${r.childrenListed}`);
  if (r.childrenTotal) head.push(`children_total: ${r.childrenTotal}`);
  if (r.links.length) body.push("## Links", "", ...r.links.map((l) => `- ${oneLine(l.kind)} ${l.key}`), "");
  if (r.children?.length) body.push("## Children", "", ...r.children.map((k) => `- ${k}`), "");
  if (r.cited.length) {
    body.push(
      "## Cited",
      "",
      ...r.cited.map(
        (c) =>
          `- ${c.at} session ${c.session} entry ${c.entry}` +
          `${c.side ? ` S${c.side}` : ""}${c.n ? ` M${c.n}` : ""}: ${quoted(c.quote)}`,
      ),
      "",
    );
  }
  return `---\n${head.join("\n")}\n---\n${body.length ? "\n" + body.join("\n") : ""}`;
}

const CITED = /^- (\S+) session (\S+) entry (\S+)(?: S(\d+))?(?: M(\d+))?: (.*)$/;
const LINK = /^- (.+) (\S+)$/;
const AS_OF = /^(\S+) via (\S+)$/;

/** Reads a record file; undefined when it is not one. */
export function parseRecord(text: string): TicketRecord | undefined {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text.replace(/\r\n/g, "\n"));
  if (!m) return undefined;
  const head = new Map<string, string>();
  for (const line of m[1].split("\n")) {
    const at = line.indexOf(":");
    if (at > 0) head.set(line.slice(0, at).trim(), line.slice(at + 1).trim());
  }
  const key = head.get("key");
  if (!key || !isTicketKey(key)) return undefined;
  const r: TicketRecord = { key, links: [], cited: [] };
  if (head.get("url")) r.url = unquote(head.get("url")!);
  for (const f of FIELDS) {
    const value = head.get(f);
    if (value === undefined) continue;
    const asOf = AS_OF.exec(head.get(`${f}_as_of`) ?? "");
    r[f] = { value: unquote(value), at: asOf?.[1] ?? "", via: asOf?.[2] ?? "" };
  }
  if (head.get("fetched")) r.fetched = head.get("fetched");
  if (head.get("missing") === "true") r.missing = true;
  if (head.get("children_listed")) {
    r.childrenListed = head.get("children_listed");
    r.children = [];
  }
  const total = Number(head.get("children_total"));
  if (total > 0) r.childrenTotal = total;
  let section = "";
  const gist: string[] = [];
  for (const line of m[2].split("\n")) {
    const heading = /^## (.+)$/.exec(line);
    if (heading) {
      section = heading[1].trim().toLowerCase();
      continue;
    }
    if (!line.trim()) continue;
    if (section === "") gist.push(line.trim());
    else if (section === "links") {
      const l = LINK.exec(line.trim());
      if (l && isTicketKey(l[2])) r.links.push({ kind: l[1].trim(), key: l[2] });
    } else if (section === "children") {
      const k = /^- (\S+)$/.exec(line.trim())?.[1];
      if (k && isTicketKey(k)) (r.children ??= []).push(k);
    } else if (section === "cited") {
      const c = CITED.exec(line.trim());
      if (c) {
        r.cited.push({
          at: c[1],
          session: c[2],
          entry: c[3],
          ...(c[4] ? { side: Number(c[4]) } : {}),
          ...(c[5] ? { n: Number(c[5]) } : {}),
          quote: unquote(c[6]),
        });
      }
    }
  }
  if (gist.length) r.gist = gist.join(" ");
  return r;
}

// --- changing records ----------------------------------------------------------------

export const emptyRecord = (key: string): TicketRecord => ({ key, links: [], cited: [] });

/** Sets a field unless what is there was learned later: the newest value wins, whatever its source. */
function setField(r: TicketRecord, f: Field, value: string | undefined, at: string, via: string): boolean {
  const v = value && oneLine(value);
  if (!v) return false;
  const old = r[f];
  if (old && old.at > at) return false;
  if (old && old.value === v && old.via === via && old.at === at) return false;
  r[f] = { value: v, at, via };
  return true;
}

/**
 * Applies one read of a ticket. The ticket's own fields, gist and links are
 * replaced; each linked ticket gets the fields the read gave for it, and, while it
 * is a stub, the link back. Returns the keys whose records changed.
 */
export function applyFacts(
  records: Map<string, TicketRecord>,
  key: string,
  facts: TicketFacts,
  at: string,
  via: "fetch" | "claude",
): string[] {
  const changed = new Set<string>([key]);
  const r = records.get(key) ?? emptyRecord(key);
  records.set(key, r);
  r.fetched = at;
  if (!facts.found) {
    r.missing = true;
    return [...changed];
  }
  delete r.missing;
  if (facts.url) r.url = facts.url;
  setField(r, "title", facts.title, at, via);
  setField(r, "status", facts.status, at, via);
  setField(r, "type", facts.type, at, via);
  if (facts.gist) r.gist = oneLine(facts.gist);
  const links: TicketLink[] = [];
  for (const l of facts.links ?? []) {
    if (!isTicketKey(l.key) || l.key === key) continue;
    if (!links.some((x) => x.key === l.key && x.kind === l.kind)) links.push({ kind: oneLine(l.kind), key: l.key });
    const other = records.get(l.key) ?? emptyRecord(l.key);
    records.set(l.key, other);
    let touched = setField(other, "title", l.title, at, key);
    touched = setField(other, "status", l.status, at, key) || touched;
    touched = setField(other, "type", l.issueType, at, key) || touched;
    if (!other.fetched) {
      const back = { kind: oneLine(l.inverse || `linked from`), key };
      const i = other.links.findIndex((x) => x.key === key);
      if (i < 0) other.links.push(back);
      else if (other.links[i].kind !== back.kind) other.links[i] = back;
      touched = true;
    }
    if (touched) changed.add(l.key);
  }
  r.links = links;
  return [...changed];
}

/** What one listing of an epic's children tells: each child, and how many there are in all. */
export interface ChildrenFacts {
  children: LinkedTicket[];
  /** The tracker's count, when it gives one. */
  total?: number;
}

/** Whether a ticket is an epic whose children can be listed: a tracker's, or a GitLab group's. GitHub gives sub-issues with the issue. */
export function canListChildren(key: string, type: string | undefined): boolean {
  if (!type || !/epic/i.test(type)) return false;
  return !isIssueKey(key) || key.includes("&");
}

/**
 * Applies one listing of an epic's children: the list is replaced, each child gets
 * the fields the listing gave and, while it is a stub, a parent link back. A stub
 * that is no longer a child loses that link. Returns the keys whose records changed.
 */
export function applyChildren(records: Map<string, TicketRecord>, key: string, facts: ChildrenFacts, at: string): string[] {
  const changed = new Set<string>([key]);
  const r = records.get(key) ?? emptyRecord(key);
  records.set(key, r);
  const keys: string[] = [];
  for (const c of facts.children) {
    if (!isTicketKey(c.key) || c.key === key || keys.includes(c.key)) continue;
    keys.push(c.key);
    const child = records.get(c.key) ?? emptyRecord(c.key);
    records.set(c.key, child);
    let touched = setField(child, "title", c.title, at, key);
    touched = setField(child, "status", c.status, at, key) || touched;
    touched = setField(child, "type", c.issueType, at, key) || touched;
    if (!child.fetched && !child.links.some((l) => l.key === key && l.kind === "parent")) {
      child.links = [...child.links.filter((l) => l.key !== key), { kind: "parent", key }];
      touched = true;
    }
    if (touched) changed.add(c.key);
  }
  for (const old of r.children ?? []) {
    const child = records.get(old);
    if (keys.includes(old) || !child || child.fetched) continue;
    const kept = child.links.filter((l) => !(l.key === key && l.kind === "parent"));
    if (kept.length !== child.links.length) {
      child.links = kept;
      changed.add(old);
    }
  }
  r.children = keys;
  r.childrenListed = at;
  if (facts.total && facts.total > keys.length) r.childrenTotal = facts.total;
  else delete r.childrenTotal;
  return [...changed];
}

/** Adds a citation, once per message; the newest are kept. Returns false when it was there. */
export function addCitation(r: TicketRecord, c: Citation): boolean {
  if (r.cited.some((x) => x.session === c.session && x.entry === c.entry)) return false;
  r.cited.push({ ...c, quote: oneLine(c.quote).slice(0, 200) });
  r.cited.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  if (r.cited.length > MAX_CITATIONS) r.cited.splice(0, r.cited.length - MAX_CITATIONS);
  return true;
}

/** The sentence around the key, for a citation. */
export function quoteAround(text: string, key: string): string {
  const flat = oneLine(text.replace(/\[\[([^\[\]\n]+)\]\]/g, "$1"));
  const at = flat.indexOf(key);
  if (at < 0) return flat.slice(0, 160);
  const start = Math.max(0, at - 80);
  const end = Math.min(flat.length, at + key.length + 80);
  return `${start > 0 ? "…" : ""}${flat.slice(start, end)}${end < flat.length ? "…" : ""}`;
}

// --- reading records -----------------------------------------------------------------

export type StatusClass = "done" | "active" | "todo" | "unknown";

/** A rough category for a tracker's status name, for colour. */
export function statusClass(status: string | undefined): StatusClass {
  if (!status) return "unknown";
  const s = status.toLowerCase();
  if (/done|closed|resolved|released|merged|fixed|complete|cancel|won't|rejected|deployed/.test(s)) return "done";
  if (/progress|review|test|qa|doing|develop|implement|verif|block|staging/.test(s)) return "active";
  return "todo";
}

/** What a hover card shows about a ticket. */
export function ticketCard(r: TicketRecord, fetching: boolean, listing = false): TicketCard {
  return {
    key: r.key,
    url: r.url,
    title: r.title,
    status: r.status,
    type: r.type,
    fetched: r.fetched,
    missing: r.missing,
    gist: r.gist,
    links: r.links,
    ...(r.childrenListed ? { children: (r.children ?? []).map((key) => ({ key })), childrenListed: r.childrenListed } : {}),
    ...(r.childrenTotal ? { childrenTotal: r.childrenTotal } : {}),
    cited: r.cited.length,
    ...(r.cited[0]
      ? { origin: { session: r.cited[0].session, message: r.cited[0].entry, gist: r.cited[0].quote, of: r.title?.value ? `${r.key}: ${r.title.value}` : r.key } }
      : {}),
    fetching,
    listing,
  };
}

/** What the graph needs of a ticket: a record, or the card the page gets. */
export type GraphTicket = Pick<TicketRecord, "key" | "links" | "title" | "status" | "fetched"> & {
  label?: string;
  /** An epic's listed children: keys on a record, objects on a card. */
  children?: Array<string | { key: string }>;
};

const childKeys = (t: GraphTicket | undefined): string[] => (t?.children ?? []).map((c) => (typeof c === "string" ? c : c.key));

/** The links of a ticket: its own, its listed children, and those other records point at it with. */
export function neighbours(records: Map<string, GraphTicket>, key: string): TicketLink[] {
  const out: TicketLink[] = [...(records.get(key)?.links ?? [])];
  for (const c of childKeys(records.get(key))) if (!out.some((l) => l.key === c)) out.push({ kind: "child", key: c });
  for (const r of records.values()) {
    if (r.key === key || out.some((l) => l.key === r.key)) continue;
    const back = r.links.find((l) => l.key === key);
    // Seen from the other end: "PLT-1 blocks this" reads as "← blocks PLT-1".
    if (back) out.push({ kind: `← ${back.kind}`, key: r.key });
  }
  return out;
}

export interface Graph {
  /** Mermaid flowchart source. */
  source: string;
  /** Node id in the source → ticket key. */
  nodes: Record<string, string>;
  /** Node id of a "+N children" box → the epic whose children it folds. */
  folds: Record<string, string>;
}

function label(r: GraphTicket | undefined, key: string): string {
  const title = r?.title?.value ? oneLine(r.title.value) : "";
  const short = title.length > 42 ? title.slice(0, 41) + "…" : title;
  const status = r?.status?.value ? ` · ${r.status.value}` : "";
  const text = `${r?.label ?? key}${status}${short ? `\n${short}` : ""}`;
  // Mermaid entity codes keep quotes and markup characters literal inside "…".
  return text.replace(/[#"<>&]/g, (c) => `#${c.charCodeAt(0)};`).replace(/\n/g, "<br/>");
}

/**
 * The tickets within `hops` links of the centre, as a Mermaid flowchart. Each pair
 * of tickets gets one edge, from whichever record holds the link. Colour shows the
 * status; a dashed border marks a stub, whose own links are not known. An epic's
 * children past the first few are folded into one box, unless the epic is in `expanded`.
 */
export function ticketGraph(
  records: Map<string, GraphTicket>,
  center: string,
  hops = 2,
  dark = false,
  expanded: ReadonlySet<string> = new Set(),
): Graph {
  const depth = new Map<string, number>([[center, 0]]);
  // One edge per pair; a fetched ticket's own link wins over a stub's link back to it.
  const edges = new Map<string, { from: string; to: string; kind: string; fetched: boolean }>();
  const queue = [center];
  while (queue.length) {
    const key = queue.shift()!;
    const d = depth.get(key)!;
    if (d >= hops) continue;
    const kids = childKeys(records.get(key));
    const folded = kids.length > SHOWN_CHILDREN && !expanded.has(key) ? new Set(kids.slice(SHOWN_CHILDREN)) : undefined;
    for (const l of neighbours(records, key)) {
      if (folded?.has(l.key) && !depth.has(l.key)) continue;
      const pair = [key, l.key].sort().join(" ");
      const edge = l.kind.startsWith("← ") ? { from: l.key, to: key, kind: l.kind.slice(2) } : { from: key, to: l.key, kind: l.kind };
      const fetched = Boolean(records.get(edge.from)?.fetched);
      const had = edges.get(pair);
      if (!had || (fetched && !had.fetched)) edges.set(pair, { ...edge, fetched });
      if (!depth.has(l.key)) {
        depth.set(l.key, d + 1);
        queue.push(l.key);
      }
    }
  }
  const ids = new Map<string, string>();
  const nodes: Record<string, string> = {};
  [...depth.keys()].forEach((key, i) => {
    ids.set(key, `n${i}`);
    nodes[`n${i}`] = key;
  });
  const palette = dark
    ? { done: "#1e3a2a,#4caf72", active: "#1d3150,#4a8fe0", todo: "#2d2d2d,#8a8a8a", unknown: "#2d2d2d,#666666", text: "#e6e6e6" }
    : { done: "#e3f4e8,#2e8b57", active: "#e2edfb,#2f6fcf", todo: "#f1f1f1,#7a7a7a", unknown: "#fafafa,#aaaaaa", text: "#1f1f1f" };
  const lines = ["flowchart LR"];
  for (const [key, id] of ids) lines.push(`  ${id}["${label(records.get(key), key)}"]`);
  for (const e of edges.values()) lines.push(`  ${ids.get(e.from)} -->|"${e.kind.replace(/["#|]/g, " ")}"| ${ids.get(e.to)}`);
  // Each epic reached before the last hop with children left out gets one box for them.
  const folds: Record<string, string> = {};
  const foldLines: string[] = [];
  for (const [key, d] of depth) {
    if (d >= hops || expanded.has(key)) continue;
    const kids = childKeys(records.get(key));
    if (kids.length <= SHOWN_CHILDREN) continue;
    const hidden = kids.filter((k) => !depth.has(k)).length;
    if (!hidden) continue;
    const id = `f${Object.keys(folds).length}`;
    folds[id] = key;
    foldLines.push(`  ${id}["+${hidden} children"]`, `  ${ids.get(key)} -->|"child"| ${id}`, `  class ${id} fold`);
  }
  for (const c of ["done", "active", "todo", "unknown"] as const) {
    const [fill, stroke] = palette[c].split(",");
    lines.push(`  classDef ${c} fill:${fill},stroke:${stroke},color:${palette.text}`);
    lines.push(`  classDef ${c}Stub fill:${fill},stroke:${stroke},color:${palette.text},stroke-dasharray:4 3`);
  }
  for (const [key, id] of ids) {
    const r = records.get(key);
    lines.push(`  class ${id} ${statusClass(r?.status?.value)}${r?.fetched ? "" : "Stub"}`);
  }
  const [fill, stroke] = palette.unknown.split(",");
  lines.push(`  classDef fold fill:${fill},stroke:${stroke},color:${palette.text},stroke-dasharray:2 3`, ...foldLines);
  lines.push(`  style ${ids.get(center)} stroke-width:3px`);
  return { source: lines.join("\n"), nodes, folds };
}
