// The outline page: the open conversation's phases of work, the user's messages in
// each, and the decisions, terms, tickets and side discussions each message's turn
// brought in. Rows
// show the same cards as the conversation; clicking one scrolls the panel to it.

import { phaseTitle, type CodeNamesMessage, type FromOutline, type OutlineItem, type OutlineMessage, type OutlinePhase, type TicketCard, type ToOutline } from "../src/core/types.ts";
import { applyTermColours, termKey, escapeHtml, excerpt, plain, sideCard } from "./cards.ts";
import { Hover, LIST_HOVER_DELAY } from "./hover.ts";
import { row, rowCard, ticketLook } from "./rows.ts";

declare function acquireVsCodeApi(): {
  postMessage(message: FromOutline): void;
  getState(): { folded: string[] } | undefined;
  setState(state: { folded: string[] }): void;
};

const vscode = acquireVsCodeApi();
const lists = document.getElementById("lists")!;
const card = document.getElementById("card")!;

let state: ToOutline | undefined;
let tickets = new Map<string, TicketCard>();
/** Phases folded by the user, by their first message ("M5"), which stays put as the phase grows. */
const folded = new Set<string>(vscode.getState()?.folded ?? []);

// --- rows -------------------------------------------------------------------------

const span = (p: OutlinePhase) => {
  const first = p.messages[0].n;
  const last = p.messages[p.messages.length - 1].n;
  return first === last ? `M${first}` : `M${first}–M${last}`;
};

function itemRow(i: OutlineItem): string {
  const at = { kind: i.kind, key: i.key, path: `${i.entryId}/${i.key}`, depth: 2, entry: i.entryId };
  if (i.kind === "ticket") {
    return row(at, { ...ticketLook(tickets.get(i.key)), label: `<span class="key">${escapeHtml(tickets.get(i.key)?.label ?? i.key)}</span>` });
  }
  const id = Number(i.key.slice(1));
  if (i.kind === "side") {
    const s = state?.sides.find((x) => x.id === id);
    return row(at, { icon: s?.status === "merged" ? "dot-done" : "dot-open", label: `<span class="key">${i.key}:</span> ${escapeHtml(excerpt(s?.quote ?? "", 120))}` });
  }
  if (i.kind === "decision") {
    const d = state?.snapshot.decisions.find((x) => x.id === id);
    return row(at, { icon: d && d.status !== "open" ? "dot-done" : "dot-open", label: `<span class="key">${i.key}:</span> ${plain(d?.text ?? "")}` });
  }
  const t = state?.snapshot.terms.find((x) => x.id === id);
  const settled = t?.status === "settled";
  return row(at, { icon: settled ? "term-settled" : "term-open", label: escapeHtml(settled ? t!.term : t?.rec || t?.idea || i.key) });
}

function messageRows(m: OutlineMessage): string {
  return (
    row(
      { kind: "message", key: `M${m.n}`, path: m.entryId, depth: 1, entry: m.entryId },
      { icon: "none", label: `<span class="key">M${m.n}</span> ${escapeHtml(m.text)}` },
    ) + m.items.map(itemRow).join("")
  );
}

function phaseRows(p: OutlinePhase): string {
  const id = `M${p.messages[0].n}`;
  const shut = folded.has(id);
  return (
    row(
      { kind: "phase", key: id, path: `phase/${id}` },
      {
        twisty: shut ? "▸" : "▾",
        icon: "none",
        label: p.phase ? phaseTitle(p.phase) : `<span class="unlabelled">${escapeHtml(state?.unlabelled ?? phaseTitle())}</span>`,
        desc: span(p),
      },
    ) + (shut ? "" : p.messages.map(messageRows).join(""))
  );
}

function render(): void {
  if (!state) return;
  if (!state.open) {
    hover.close();
    lists.innerHTML = `<p class="empty">Open the conversation to see its outline.</p>`;
    return;
  }
  const focusPath = (document.activeElement as HTMLElement | null)?.dataset?.path;
  lists.innerHTML = state.phases.length
    ? state.phases.map(phaseRows).join("")
    : `<p class="empty">No messages yet. Each one shows here under the kind of work it started.</p>`;
  const find = (path?: string) => (path ? lists.querySelector<HTMLElement>(`.row[data-path="${CSS.escape(path)}"]`) ?? undefined : undefined);
  find(focusPath)?.focus();
  const again = find(hover.shown?.dataset.path);
  if (again) {
    if (hover.pinned) hover.pinned = again;
    hover.shown = again;
    hover.refresh();
  } else if (hover.shown && !hover.shown.isConnected && !card.contains(document.activeElement)) hover.close();
}

// --- cards and actions ------------------------------------------------------------

const rowOf = (node: EventTarget | null) => (node as HTMLElement | null)?.closest?.<HTMLElement>(".row") ?? undefined;

const hover = new Hover({
  card,
  target: rowOf,
  content(el) {
    if (!state) return "";
    if (el.dataset.kind === "side") {
      const s = state.sides.find((x) => `S${x.id}` === el.dataset.key);
      return s ? sideCard(s, { click: "Click to scroll to the passage.", button: "open" }) : "";
    }
    return rowCard(el, { ...state, tickets, codeNames: hover.codeNames });
  },
  decision: (id) => state?.snapshot.decisions.find((d) => d.id === id),
  post: (m) => vscode.postMessage(m),
});
hover.watch(lists, { focus: true, delay: LIST_HOVER_DELAY });
hover.closeOnScroll();

function fold(el: HTMLElement, shut?: boolean): void {
  const id = el.dataset.key!;
  if (shut ?? !folded.has(id)) folded.add(id);
  else folded.delete(id);
  vscode.setState({ folded: [...folded] });
  render();
}

/** A phase folds; anything else scrolls the panel to where it came up. */
function activate(el: HTMLElement): void {
  if (hover.pinned) hover.close();
  if (el.dataset.kind === "phase") fold(el);
  else if (el.dataset.entry) {
    const side = el.dataset.kind === "side" ? Number(el.dataset.key!.slice(1)) : undefined;
    vscode.postMessage({ type: "revealEntry", entryId: el.dataset.entry, ...(side ? { side } : {}) });
  }
}

lists.addEventListener("click", (e) => {
  const el = rowOf(e.target);
  if (!el) return;
  el.focus();
  activate(el);
});

// Up and Down move between rows, Right and Left open and close a phase.
lists.addEventListener("keydown", (e) => {
  const el = rowOf(e.target);
  if (e.key === "Escape") return hover.close();
  if (!el) return;
  const go = termKey(e, el);
  if (go) return vscode.postMessage(go);
  const rows = Array.from(lists.querySelectorAll<HTMLElement>(".row"));
  const at = rows.indexOf(el);
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    rows[Math.max(0, Math.min(rows.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)))]?.focus();
  } else if (e.key === "Enter") {
    e.preventDefault();
    activate(el);
  } else if (el.dataset.kind === "phase" && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
    fold(el, e.key === "ArrowLeft");
  }
});
lists.addEventListener("focusin", () => {
  for (const r of Array.from(lists.querySelectorAll<HTMLElement>(".row"))) r.tabIndex = r === document.activeElement ? 0 : -1;
});

window.addEventListener("message", (event: MessageEvent<ToOutline | CodeNamesMessage>) => {
  if (event.data.type === "codeNames") return hover.codeNamesCame(event.data.id, event.data.names);
  state = event.data;
  applyTermColours(state.termColors);
  tickets = new Map(state.tickets.map((t) => [t.key, t]));
  render();
  const first = lists.querySelector<HTMLElement>(".row");
  if (first && !lists.querySelector('.row[tabindex="0"]')) first.tabIndex = 0;
});

vscode.postMessage({ type: "ready" });
