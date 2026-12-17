// Go to origin (P41), the button every card about a term, a decision or a ticket
// has when it knows where that came from: the panel opens at the message, or the
// gist shows when the transcript is gone. Without one, a muted line above the
// buttons says it was not recorded, and why.

import type { Origin } from "../src/core/types.ts";

const attr = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Without an origin, the muted line saying why, for above the card's buttons. */
export function noOriginLine(o: Origin | undefined, why: string): string {
  return o ? "" : `<p class="muted origin-none">${attr(why)}</p>`;
}

/** The button, with the origin in its data; nothing without one (see noOriginLine). */
export function originButton(o: Origin | undefined): string {
  if (!o) return "";
  const data =
    `data-session="${attr(o.session)}"` +
    (o.message ? ` data-message="${attr(o.message)}"` : "") +
    (o.gist ? ` data-gist="${attr(o.gist)}"` : "") +
    (o.of ? ` data-of="${attr(o.of)}"` : "") +
    (o.number !== undefined ? ` data-number="${o.number}"` : "");
  const title = o.gist ? `From: ${o.gist}` : `Session ${o.session.slice(0, 8)}`;
  return `<button type="button" class="secondary" data-action="go-to-origin" ${data} title="${attr(title)}">Go to origin</button>`;
}

/** The origin a Go to origin button carries. */
export function originOf(button: HTMLElement): Origin {
  const { session = "", message, gist, of, number } = button.dataset;
  return { session, ...(message ? { message } : {}), ...(gist ? { gist } : {}), ...(of ? { of } : {}), ...(number ? { number: Number(number) } : {}) };
}
