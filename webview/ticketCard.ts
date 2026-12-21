// A ticket's hover card, shared by the conversation panel and the ticket graph.

import { isIssueKey } from "../src/core/issues.ts";
import { SHOWN_CHILDREN, statusClass } from "../src/core/tickets.ts";
import type { TicketCard, TicketField } from "../src/core/types.ts";
import { noOriginLine, originButton } from "./origin.ts";
import { NO_ORIGIN } from "../src/core/origin.ts";

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** 14:02 today, else the date and time. */
export function when(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString([], { day: "numeric", month: "short" })} ${time}`;
}

/** "as of 14:02 via PLT-123", "fetched 14:02", "from Claude's lookup at 14:02". */
function asOf(f: TicketField): string {
  if (f.via === "fetch") return `fetched ${when(f.at)}`;
  if (f.via === "claude") return `from Claude's lookup at ${when(f.at)}`;
  return `as of ${when(f.at)} via ${escapeHtml(f.via)}`;
}

/**
 * ADR 20261221-084954: Go to definition and Find references on the card of an ADR,
 * a document item or a ticket, as a term's card has them (P40), the answers F12 and
 * Shift+F12 give on it in a document.
 */
export function refNav(kind: "document" | "ticket", key: string): string {
  const data = `data-kind="${kind}" data-key="${escapeHtml(key)}"`;
  return (
    `<button type="button" class="secondary" data-action="ref-definition" ${data} title="F12 on a focused reference">Go to definition</button>` +
    `<button type="button" class="secondary" data-action="ref-references" ${data} title="Shift+F12 on a focused reference">Find references</button>`
  );
}

export interface CardOptions {
  fetchCost: string;
  /** The link from hitm.ticketUrl, or the tracker's own. */
  url?: string;
  /** "Expand" in the graph, "Fetch" elsewhere. */
  fetchLabel: string;
  /** Show graph, in the conversation; Centre here, in the graph. */
  graph: "show" | "center";
  /** Whether any links are known, its own or other tickets' to it; default its own. */
  linked?: boolean;
  /** Go to where the conversation cites it, in the sidebar. */
  goto?: boolean;
  /** Go to definition and Find references (P40), where the extension answers them: not in the graph. */
  nav?: boolean;
}

export function ticketCardHtml(key: string, t: TicketCard | undefined, o: CardOptions): string {
  const badges = [
    t?.type ? `<span class="badge">${escapeHtml(t.type.value)}</span>` : `<span class="badge">${isIssueKey(key) ? "issue" : "ticket"}</span>`,
    t?.status ? `<span class="badge status-${statusClass(t.status.value)}">${escapeHtml(t.status.value)}</span>` : "",
    t?.missing ? `<span class="badge missing">not found</span>` : "",
  ].join("");
  const parts = [`<div class="card-head"><span class="card-key">${escapeHtml(t?.label ?? key)}</span>${badges}</div>`];
  if (t?.title) parts.push(`<div class="card-title">${escapeHtml(t.title.value)}</div>`);
  if (t?.gist) parts.push(`<p>${escapeHtml(t.gist)}</p>`);
  if (t?.missing) parts.push(`<p class="muted">The tracker has no such ticket (checked ${when(t.fetched ?? "")}).</p>`);
  else if (t?.fetching) parts.push(`<p class="muted">Fetching…</p>`);
  else if (t?.status) parts.push(`<p class="muted">Status ${asOf(t.status)}.${t.fetched ? "" : " Its own links are not fetched."}</p>`);
  else parts.push(`<p class="muted">Not fetched yet.</p>`);
  if (t?.links.length) {
    const shown = t.links.slice(0, 8);
    parts.push(
      `<ul class="card-links">${shown.map((l) => `<li><span class="muted">${escapeHtml(l.kind)}</span> ${escapeHtml(l.label ?? l.key)}</li>`).join("")}` +
        `${t.links.length > shown.length ? `<li class="muted">and ${t.links.length - shown.length} more</li>` : ""}</ul>`,
    );
  }
  if (t?.childrenListed) {
    const kids = t.children ?? [];
    const all = Math.max(t.childrenTotal ?? 0, kids.length);
    const shown = kids.slice(0, SHOWN_CHILDREN);
    const head = `<p class="muted">${all ? `${all} ${all === 1 ? "child" : "children"}` : "No children"}, listed ${when(t.childrenListed)}${all > kids.length ? `; the first ${kids.length} kept` : ""}.</p>`;
    parts.push(
      head +
        (shown.length
          ? `<ul class="card-links">${shown.map((c) => `<li>${escapeHtml(c.label ?? c.key)}</li>`).join("")}` +
            `${all > shown.length ? `<li class="muted">and ${all - shown.length} more</li>` : ""}</ul>`
          : ""),
    );
  } else if (t?.listing) parts.push(`<p class="muted">Listing children…</p>`);
  if (t?.cited) parts.push(`<p class="muted">Cited in ${t.cited} ${t.cited === 1 ? "place" : "places"}.</p>`);
  if (t) parts.push(noOriginLine(t.origin, NO_ORIGIN.ticket));
  const buttons: string[] = [];
  // A ticket marked not found can be fetched again: the tracker may have been unreachable, or the key made since.
  if (!t?.fetching) {
    const label = t?.fetched ? "Fetch again" : o.fetchLabel;
    const cost = t?.fetchCost ?? o.fetchCost;
    const what = t?.fetchCost ? "Reads it through gh or glab, then writes a gist" : "Reads the tracker";
    buttons.push(`<button type="button" data-action="fetch-ticket" data-key="${escapeHtml(key)}" title="${what}: ${escapeHtml(cost)}">${label} · ${escapeHtml(cost)}</button>`);
  }
  if (t?.listCost && !t.listing && !t.missing) {
    const label = t.childrenListed ? "List children again" : "List children";
    const what = isIssueKey(key) ? "Reads its issues and child epics through glab" : "Searches the tracker for its children";
    buttons.push(
      `<button type="button" class="secondary" data-action="list-children" data-key="${escapeHtml(key)}" title="${what}: ${escapeHtml(t.listCost)}">${label} · ${escapeHtml(t.listCost)}</button>`,
    );
  }
  if (o.graph === "show" && (o.linked ?? Boolean(t?.links.length))) buttons.push(`<button type="button" class="secondary" data-action="ticket-graph" data-key="${escapeHtml(key)}">Show graph</button>`);
  if (o.graph === "center") buttons.push(`<button type="button" class="secondary" data-action="center-ticket" data-key="${escapeHtml(key)}">Centre here</button>`);
  if (o.nav) buttons.push(refNav("ticket", key));
  if (o.goto) buttons.push(`<button type="button" class="secondary" data-action="goto-ticket" data-key="${escapeHtml(key)}">Go to</button>`);
  if (o.url) buttons.push(`<button type="button" class="secondary" data-action="open-ticket" data-url="${escapeHtml(o.url)}">Open</button>`);
  // P41: its first citation the record keeps.
  if (t?.origin) buttons.push(originButton(t.origin));
  if (buttons.length) parts.push(`<div class="card-actions">${buttons.join("")}</div>`);
  return parts.join("");
}
