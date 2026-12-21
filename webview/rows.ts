// Rows and their hover cards, shared by the list pages: the sidebar and the outline.

import { neighbours, statusClass, ticketLink, type GraphTicket } from "../src/core/tickets.ts";
import type { CodeName } from "../src/core/codeNames.ts";
import type { DocItem, Snapshot, TicketCard } from "../src/core/types.ts";
import { decisionCard, escapeHtml, termCard } from "./cards.ts";
import { ticketCardHtml } from "./ticketCard.ts";

export function row(
  attrs: { kind: string; key: string; path: string; depth?: number; cited?: boolean; entry?: string; line?: number },
  parts: { twisty?: string; icon: string; label: string; desc?: string; error?: boolean },
): string {
  const pad = attrs.depth ? ` style="padding-left:${8 + attrs.depth * 14}px"` : "";
  return (
    `<div class="row ref" tabindex="-1" data-kind="${attrs.kind}" data-key="${escapeHtml(attrs.key)}" data-path="${escapeHtml(attrs.path)}"` +
    `${attrs.cited ? ` data-cited="1"` : ""}${attrs.entry ? ` data-entry="${escapeHtml(attrs.entry)}"` : ""}${attrs.line ? ` data-line="${attrs.line}"` : ""}${pad}>` +
    `<span class="twisty">${parts.twisty ?? ""}</span>` +
    `<span class="icon ${parts.icon}"></span>` +
    `<span class="label">${parts.label}</span>` +
    (parts.desc ? `<span class="desc${parts.error ? " missing" : ""}">${parts.desc}</span>` : "") +
    `</div>`
  );
}

/** A ticket row's icon and description: its status, title, or why there is none. */
export function ticketLook(t: TicketCard | undefined): { icon: string; desc: string; error?: boolean } {
  const status = t?.status?.value;
  const desc = t?.fetching
    ? "fetching…"
    : [t?.title?.value, status].filter(Boolean).map((x) => escapeHtml(x!)).join(" · ") || (t?.missing ? "not in the tracker" : "not fetched");
  return { icon: t?.missing ? "missing" : `status-${statusClass(status)}${t?.fetched ? "" : " stub"}`, desc, error: t?.missing };
}

export interface CardContext {
  snapshot: Snapshot;
  tickets: Map<string, TicketCard>;
  fetchCost: string;
  ticketUrl: string;
  /** Finds an ADR by its key, for a kept decision's card; the outline has none. */
  documents?: (key: string) => DocItem | undefined;
  /** Each term's code names (P93), as the extension last sent them. */
  codeNames?: Map<number, CodeName[]>;
}

export const ticketUrlOf = (c: CardContext, key: string) => ticketLink(key, c.ticketUrl, c.tickets.get(key)?.url);

/** The card for a decision, term or ticket row; empty for other rows. */
export function rowCard(el: HTMLElement, c: CardContext): string {
  const { kind, key = "" } = el.dataset;
  if (kind === "decision") {
    const d = c.snapshot.decisions.find((x) => `D${x.id}` === key);
    return d ? decisionCard(d, c.documents) : "";
  }
  if (kind === "term") {
    const t = c.snapshot.terms.find((x) => `T${x.id}` === key);
    return t ? termCard(t, c.codeNames?.get(t.id)) : "";
  }
  if (kind === "ticket") {
    return ticketCardHtml(key, c.tickets.get(key), {
      fetchCost: c.fetchCost,
      url: ticketUrlOf(c, key),
      fetchLabel: "Fetch",
      graph: "show",
      linked: neighbours(c.tickets as Map<string, GraphTicket>, key).length > 0,
      goto: el.dataset.cited === "1",
      nav: true,
    });
  }
  return "";
}
