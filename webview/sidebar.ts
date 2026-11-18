// The sidebar page: the open conversation's decisions, the project's terms and the
// tickets the conversation cites, in folding sections. Hovering a row shows the same
// card as in the conversation, at once; its buttons work the same way.

import { decisionRows, termRows } from "../src/core/lists.ts";
import { neighbours, statusClass, type GraphTicket } from "../src/core/tickets.ts";
import type { Decision, FromSidebar, TermEntry, TicketCard, ToSidebar } from "../src/core/types.ts";
import { decisionCard, escapeHtml, plain, termCard } from "./cards.ts";
import { Hover, HOVER_DELAY } from "./hover.ts";
import { ticketCardHtml } from "./ticketCard.ts";

interface PageState {
  /** Sections and groups folded by the user, and ticket rows opened. */
  folded: string[];
  expanded: string[];
}

declare function acquireVsCodeApi(): {
  postMessage(message: FromSidebar): void;
  getState(): PageState | undefined;
  setState(state: PageState): void;
};

const vscode = acquireVsCodeApi();
const lists = document.getElementById("lists")!;
const card = document.getElementById("card")!;

let state: ToSidebar | undefined;
let tickets = new Map<string, TicketCard>();
const saved = vscode.getState();
/** Folded by default: the decided decisions and the settled terms. */
const folded = new Set<string>(saved?.folded ?? ["decided", "settled"]);
const expanded = new Set<string>(saved?.expanded ?? []);
const save = () => vscode.setState({ folded: [...folded], expanded: [...expanded] });

const urlOf = (key: string) => (state?.ticketUrl ? state.ticketUrl.replace("{key}", encodeURIComponent(key)) : tickets.get(key)?.url);

// --- rows -------------------------------------------------------------------------

function row(
  attrs: { kind: string; key: string; path: string; depth?: number; cited?: boolean },
  parts: { twisty?: string; icon: string; label: string; desc?: string; error?: boolean },
): string {
  const pad = attrs.depth ? ` style="padding-left:${8 + attrs.depth * 14}px"` : "";
  return (
    `<div class="row ref" tabindex="-1" data-kind="${attrs.kind}" data-key="${escapeHtml(attrs.key)}" data-path="${escapeHtml(attrs.path)}"` +
    `${attrs.cited ? ` data-cited="1"` : ""}${pad}>` +
    `<span class="twisty">${parts.twisty ?? ""}</span>` +
    `<span class="icon ${parts.icon}"></span>` +
    `<span class="label">${parts.label}</span>` +
    (parts.desc ? `<span class="desc${parts.error ? " missing" : ""}">${parts.desc}</span>` : "") +
    `</div>`
  );
}

function decisionRow(d: Decision): string {
  const open = d.status === "open";
  return row(
    { kind: "decision", key: `D${d.id}`, path: `D${d.id}` },
    {
      icon: open ? "dot-open" : "dot-done",
      label: `<span class="key">D${d.id}:</span> ${plain(d.text)}`,
    },
  );
}

function termRow(t: TermEntry): string {
  const open = t.status === "open";
  return row(
    { kind: "term", key: `T${t.id}`, path: `T${t.id}` },
    {
      icon: open ? "dot-open" : "dot-done",
      label: escapeHtml(open ? t.rec || t.idea : t.term),
    },
  );
}

/**
 * A ticket and, when opened, its links; `seen` stops a loop back up the path.
 * Its card has Go to when it is a ticket this conversation cites.
 */
function ticketRows(key: string, path: string, depth: number, link: string, seen: Set<string>, cited = true): string {
  const t = tickets.get(key);
  const links = neighbours(tickets as Map<string, GraphTicket>, key).filter((l) => !seen.has(l.key));
  const open = expanded.has(path);
  const status = t?.status?.value;
  const desc = t?.fetching
    ? "fetching…"
    : [t?.title?.value, status].filter(Boolean).map((x) => escapeHtml(x!)).join(" · ") || (t?.missing ? "not in the tracker" : "not fetched");
  let html = row(
    { kind: "ticket", key, path, depth, cited: depth === 0 && cited },
    {
      twisty: links.length ? (open ? "▾" : "▸") : "",
      icon: t?.missing ? "missing" : `status-${statusClass(status)}${t?.fetched ? "" : " stub"}`,
      label: `${link ? `<span class="link-kind">${escapeHtml(link)}</span> ` : ""}<span class="key">${escapeHtml(key)}</span>`,
      desc,
      error: t?.missing,
    },
  );
  if (open) {
    const next = new Set([...seen, key]);
    for (const l of links) html += ticketRows(l.key, `${path}/${l.key}`, depth + 1, l.kind, next);
  }
  return html;
}

function group(id: string, title: string, count: number, body: string): string {
  if (!count) return "";
  const shut = folded.has(id);
  return (
    `<div class="group"><button type="button" class="group-head" data-fold="${id}" aria-expanded="${!shut}">` +
    `<span class="twisty">${shut ? "▸" : "▾"}</span>${title} · ${count}</button>` +
    `<div class="group-body"${shut ? " hidden" : ""}>${body}</div></div>`
  );
}

function section(id: string, title: string, body: string, empty: string): string {
  const shut = folded.has(id);
  return (
    `<section><button type="button" class="section-head" data-fold="${id}" aria-expanded="${!shut}">` +
    `<span class="twisty">${shut ? "▸" : "▾"}</span>${title}</button>` +
    `<div class="section-body"${shut ? " hidden" : ""}>${body || `<p class="empty">${empty}</p>`}</div></section>`
  );
}

function render(): void {
  if (!state) return;
  if (!state.open) {
    hover.close();
    lists.innerHTML =
      `<div class="welcome"><p>The open conversation's decisions, terms and tickets show here.</p>` +
      `<button type="button" data-do="open-conversation">Open conversation</button></div>`;
    return;
  }
  const focusPath = (document.activeElement as HTMLElement | null)?.dataset?.path;
  const d = decisionRows(state.snapshot);
  const t = termRows(state.snapshot);
  lists.innerHTML =
    section(
      "decisions",
      "Decisions",
      group("open-decisions", "Open", d.open.length, d.open.map(decisionRow).join("")) +
        group("decided", "Decided", d.decided.length, d.decided.map(decisionRow).join("")),
      "No decisions in this session yet.",
    ) +
    section(
      "terms",
      "Terms",
      group("open-terms", "Open", t.open.length, t.open.map(termRow).join("")) + group("settled", "Settled", t.settled.length, t.settled.map(termRow).join("")),
      "No terms yet. Claude proposes one when two words name the same idea.",
    ) +
    section(
      "tickets",
      "Tickets",
      group("mentioned", "Mentioned", state.ticketKeys.length, state.ticketKeys.map((k) => ticketRows(k, k, 0, "", new Set())).join("")) +
        group(
          "unmentioned",
          "Unmentioned",
          state.unmentionedKeys.length,
          state.unmentionedKeys.map((k) => ticketRows(k, `~${k}`, 0, "", new Set(), false)).join(""),
        ),
      "No tickets cited yet. Keys like PLT-123 in the conversation show here.",
    );
  // Keep focus and an open card on the same row after the lists are redrawn.
  const find = (path?: string) => (path ? lists.querySelector<HTMLElement>(`.row[data-path="${CSS.escape(path)}"]`) ?? undefined : undefined);
  find(focusPath)?.focus();
  const again = find(hover.shown?.dataset.path);
  if (again) {
    if (hover.pinned) hover.pinned = again;
    hover.shown = again;
    hover.refresh();
  } else if (hover.shown && !hover.shown.isConnected && !card.contains(document.activeElement)) hover.close();
}

// --- cards ------------------------------------------------------------------------

function content(el: HTMLElement): string {
  if (!state) return "";
  const { kind, key = "" } = el.dataset;
  if (kind === "decision") {
    const d = state.snapshot.decisions.find((x) => `D${x.id}` === key);
    return d ? decisionCard(d) : "";
  }
  if (kind === "term") {
    const t = state.snapshot.terms.find((x) => `T${x.id}` === key);
    return t ? termCard(t) : "";
  }
  if (kind === "ticket") {
    return ticketCardHtml(key, tickets.get(key), {
      fetchCost: state.fetchCost,
      url: urlOf(key),
      fetchLabel: "Fetch",
      graph: "show",
      linked: neighbours(tickets as Map<string, GraphTicket>, key).length > 0,
      goto: el.dataset.cited === "1",
    });
  }
  return "";
}

const rowOf = (node: EventTarget | null) => (node as HTMLElement | null)?.closest?.<HTMLElement>(".row") ?? undefined;

const hover = new Hover({
  card,
  target: rowOf,
  content,
  decision: (id) => state?.snapshot.decisions.find((d) => d.id === id),
  post: (m) => vscode.postMessage(m),
  action(action, button) {
    if (action !== "goto-ticket") return;
    hover.close();
    vscode.postMessage({ type: "revealTicket", key: button.dataset.key ?? "" });
  },
});
hover.watch(lists, { focus: true, delay: HOVER_DELAY });

// --- actions ----------------------------------------------------------------------

function toggle(set: Set<string>, id: string): void {
  if (set.has(id)) set.delete(id);
  else set.add(id);
  save();
  render();
}

/** What clicking a row, or Enter on it, does. A pinned card lets go, as a click elsewhere would. */
function activate(el: HTMLElement): void {
  const { kind, key = "", path = "" } = el.dataset;
  const pinnedHere = hover.pinned === el;
  if (hover.pinned) hover.close();
  if (kind === "term") {
    if (!pinnedHere) hover.togglePin(el);
    return;
  }
  if (kind === "decision") vscode.postMessage({ type: "revealDecision", id: Number(key.slice(1)) });
  else if (kind === "ticket") {
    const url = urlOf(key);
    if (url) vscode.postMessage({ type: "openUrl", url });
    else toggle(expanded, path);
  }
}

lists.addEventListener("click", (e) => {
  const target = e.target as HTMLElement;
  const fold = target.closest<HTMLElement>("[data-fold]");
  if (fold) return toggle(folded, fold.dataset.fold!);
  const button = target.closest<HTMLElement>("button[data-do]");
  const el = rowOf(target);
  if (button) {
    const what = button.dataset.do;
    if (what === "open-conversation") return vscode.postMessage({ type: "openConversation" });
    return;
  }
  if (!el) return;
  if (target.closest(".twisty") && el.dataset.kind === "ticket") return toggle(expanded, el.dataset.path!);
  el.focus();
  activate(el);
});

// Up and Down move between rows, Right and Left open and close a ticket's links.
lists.addEventListener("keydown", (e) => {
  const el = rowOf(e.target);
  if (e.key === "Escape") return hover.close();
  if (!el) return;
  const rows = Array.from(lists.querySelectorAll<HTMLElement>(".row")).filter((r) => r.offsetParent !== null);
  const at = rows.indexOf(el);
  const path = el.dataset.path!;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    rows[Math.max(0, Math.min(rows.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)))]?.focus();
  } else if (e.key === "Enter") {
    e.preventDefault();
    activate(el);
  } else if (el.dataset.kind === "ticket" && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
    if ((e.key === "ArrowRight") !== expanded.has(path) && el.querySelector(".twisty")?.textContent) toggle(expanded, path);
  }
});
// The first row is where Tab lands.
lists.addEventListener("focusin", () => {
  for (const r of Array.from(lists.querySelectorAll<HTMLElement>(".row"))) r.tabIndex = r === document.activeElement ? 0 : -1;
});

window.addEventListener("message", (event: MessageEvent<ToSidebar>) => {
  if (event.data.type !== "state") return;
  state = event.data;
  tickets = new Map(state.tickets.map((t) => [t.key, t]));
  render();
  const first = lists.querySelector<HTMLElement>(".row");
  if (first && !lists.querySelector('.row[tabindex="0"]')) first.tabIndex = 0;
});

vscode.postMessage({ type: "ready" });
