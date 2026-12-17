// The ticket graph page: draws a ticket's links two hops out with Mermaid, and a
// card for the box clicked, with Expand for a stub.

import mermaid from "mermaid";
import { ticketGraph, ticketLink, type GraphTicket } from "../src/core/tickets.ts";
import type { FromGraph, TicketCard, ToGraph } from "../src/core/types.ts";
import { escapeHtml, ticketCardHtml } from "./ticketCard.ts";
import { originOf } from "./origin.ts";

declare function acquireVsCodeApi(): { postMessage(message: FromGraph): void };
const vscode = acquireVsCodeApi();

const head = document.getElementById("head")!;
const graph = document.getElementById("graph")!;
const card = document.getElementById("card")!;

const dark = () => document.body.classList.contains("vscode-dark") || document.body.classList.contains("vscode-high-contrast");
// Mermaid 12 draws in its "neo" look by default, with a drop shadow on every box that
// blurs its outline, and a dashed stub's in particular; the classic look has none.
mermaid.initialize({
  startOnLoad: false,
  securityLevel: "strict",
  theme: dark() ? "dark" : "default",
  look: "classic",
  flowchart: { useMaxWidth: false },
});

let state: ToGraph | undefined;
let selected: string | undefined;
let drawn = "";
let count = 0;
/** Epics whose children are all shown: a +N box was clicked. */
const expanded = new Set<string>();

const byKey = () => new Map<string, TicketCard>((state?.tickets ?? []).map((t) => [t.key, t]));
const urlOf = (key: string, t?: TicketCard) => ticketLink(key, state?.ticketUrl ?? "", t?.url);

function renderCard(): void {
  if (!state || !selected) {
    card.hidden = true;
    return;
  }
  const t = byKey().get(selected);
  card.innerHTML = ticketCardHtml(selected, t, {
    fetchCost: state.fetchCost,
    url: urlOf(selected, t),
    fetchLabel: t?.fetched ? "Fetch again" : "Expand",
    graph: selected === state.center ? "show" : "center",
  });
  card.querySelector('[data-action="ticket-graph"]')?.remove();
  card.hidden = false;
}

async function render(): Promise<void> {
  if (!state) return;
  const tickets = byKey();
  const center = tickets.get(state.center);
  head.innerHTML =
    `<strong>${escapeHtml(state.center)}</strong>${center?.title ? ` ${escapeHtml(center.title.value)}` : ""}` +
    `<span class="muted"> · links two hops out</span>`;
  const g = ticketGraph(tickets as Map<string, GraphTicket>, state.center, 2, dark(), expanded);
  if (g.source !== drawn) {
    drawn = g.source;
    try {
      const { svg } = await mermaid.render(`graph-${++count}`, g.source);
      graph.innerHTML = svg;
    } catch (err) {
      graph.innerHTML = `<p class="muted">Could not draw the graph: ${escapeHtml(String((err as Error)?.message ?? err))}</p>`;
    }
    // Each box carries its ticket key, so a click knows which ticket it is.
    for (const el of Array.from(graph.querySelectorAll<SVGGElement>("g.node"))) {
      const id = el.dataset.id ?? /flowchart-([nf]\d+)-/.exec(el.id)?.[1];
      if (id && g.folds[id]) {
        el.dataset.fold = g.folds[id];
        continue;
      }
      const key = id && g.nodes[id];
      if (!key) continue;
      el.dataset.key = key;
      el.classList.toggle("selected", key === selected);
    }
    if (Object.keys(g.nodes).length === 1) {
      graph.insertAdjacentHTML("beforeend", `<p class="muted">No links known. Fetch it to read its links from the tracker.</p>`);
    }
  }
  renderCard();
}

graph.addEventListener("click", (e) => {
  const fold = (e.target as Element).closest?.<SVGGElement>("g.node[data-fold]");
  if (fold) {
    expanded.add(fold.dataset.fold!);
    void render();
    return;
  }
  const node = (e.target as Element).closest?.<SVGGElement>("g.node[data-key]");
  if (!node) return;
  selected = node.dataset.key;
  for (const el of Array.from(graph.querySelectorAll<SVGGElement>("g.node"))) el.classList.toggle("selected", el === node);
  renderCard();
});

card.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest?.<HTMLElement>("button[data-action]");
  if (!b) return;
  const key = b.dataset.key ?? "";
  if (b.dataset.action === "fetch-ticket") {
    b.setAttribute("disabled", "");
    vscode.postMessage({ type: "fetch", key });
  } else if (b.dataset.action === "list-children") {
    b.setAttribute("disabled", "");
    vscode.postMessage({ type: "listChildren", key });
  } else if (b.dataset.action === "center-ticket") vscode.postMessage({ type: "center", key });
  else if (b.dataset.action === "open-ticket") vscode.postMessage({ type: "openUrl", url: b.dataset.url ?? "" });
  else if (b.dataset.action === "go-to-origin") vscode.postMessage({ type: "goToOrigin", origin: originOf(b) });
});

window.addEventListener("message", (event: MessageEvent<ToGraph>) => {
  if (event.data.type !== "graph") return;
  if (state?.center !== event.data.center) selected = event.data.center;
  state = event.data;
  void render();
});

vscode.postMessage({ type: "ready" });
