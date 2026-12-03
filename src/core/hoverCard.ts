// The panel's term cards (webview/cards.ts) drawn for VS Code's editor hover, so a
// term's card looks the same in a document and in the conversation panel. A hover
// takes only a checked subset of HTML: spans styled with a colour, a background
// colour (hex or a theme colour), inline-block and a border radius, and links,
// `command:` ones when trusted. So the card is the same blocks in the same order,
// with the same words: a status pill with a tinted fill (as the panel's badges
// have), grey secondary lines, and its buttons as chips that run commands.
// VS Code's client draws these; other editors get the server's plain Markdown.
// Free of VS Code, so tests run in Node.

import { canRetire, type NearHit, nearMessage, retireTitle, wordToRetire } from "./nearMatch.ts";
import { OPEN_STATUS, otherWords, otherWordsLabel, placesText, type Spread } from "./termMatch.ts";
import type { TermColors } from "./theme.ts";
import type { TermEntry } from "./types.ts";

/** The commands a card's chips run, by what they do. */
export const HOVER_COMMANDS = {
  show: "hitm.showTerm",
  settle: "hitm.settleTerm",
  retire: "hitm.terms.retireToo",
} as const;

/** Where the hover is: the document's folder, which names the project, and the document and line, for Retire it too. */
export interface HoverPlace {
  folder: string;
  uri: string;
  /** 1-based, as `terms alias … @ path:line` takes it. */
  line: number;
}

/** The colours VS Code uses where a hover may only name a hex colour or a theme colour. */
const MUTED = "var(--vscode-descriptionForeground)";
const GREY = "#808080";
/** The tint behind a pill's text, as the panel's `color-mix(… 18%, transparent)`. */
const TINT = "2e";

const html = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Text a hover shows as written: HTML-escaped, and Markdown's marks escaped too. */
export function text(value: string): string {
  return html(value.replace(/\[\[([^\[\]\n]+)\]\]/g, "$1")).replace(/([\\`*_[\]#|~!])/g, "\\$1");
}

const code = (word: string) => `<code>${html(word)}</code>`;

/** A colour a hover's style accepts with a tint: `#rgb` or `#rrggbb`, as six digits; else undefined. */
function hex(colour: string | undefined): string | undefined {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(colour?.trim() ?? "");
  if (!m) return undefined;
  const digits = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return `#${digits}`;
}

/** A pill: TEXT in COLOUR on a tint of it, rounded, as the panel's badges. */
export function pill(label: string, colour: string | undefined): string {
  const c = hex(colour);
  const style = c ? `color:${c};background-color:${c}${TINT};` : `color:${MUTED};background-color:${GREY}${TINT};`;
  return `<span style="${style}display:inline-block;border-radius:9px;">&nbsp;${html(label)}&nbsp;</span>`;
}

const muted = (inner: string) => `<span style="color:${MUTED};">${inner}</span>`;

/** A button drawn as an image, as the panel draws it; undefined leaves the flat chip. */
export type ButtonImages = (label: string, primary: boolean) => { src: string; width: number; height: number } | undefined;

/** The colours of the panel's buttons, primary and secondary, from the theme. */
export interface ButtonColours {
  background: string;
  foreground: string;
  secondaryBackground: string;
  secondaryForeground: string;
}

/** VS Code's own button colours, where the theme names none. */
export function defaultButtonColours(dark: boolean): ButtonColours {
  return dark
    ? { background: "#0e639c", foreground: "#ffffff", secondaryBackground: "#3a3d41", secondaryForeground: "#ffffff" }
    : { background: "#007acc", foreground: "#ffffff", secondaryBackground: "#5f6a79", secondaryForeground: "#ffffff" };
}

/** The panel's button, in its card: 12px text, 4px by 14px padding, a 3px radius. */
const BUTTON = { size: 12, padX: 14, padY: 4, line: 16, radius: 3 };
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, Ubuntu, sans-serif";

/**
 * About how wide LABEL is at SIZE in the system's UI font. An image cannot measure
 * its text, so its width comes from this; the text is centred, so an error splits
 * evenly between the two sides' padding.
 */
export function textWidth(label: string, size: number): number {
  let em = 0;
  for (const c of label) {
    if (" .,:;'!|ijlI".includes(c)) em += 0.28;
    else if ("ftr()[]-".includes(c)) em += 0.36;
    else if ("mwMW…".includes(c)) em += 0.86;
    else if (c >= "A" && c <= "Z") em += 0.66;
    else em += 0.54;
  }
  return em * size;
}

/** The panel's button as an SVG image: LABEL on a rounded rectangle in the button's colours. */
export function buttonSvg(label: string, primary: boolean, colours: ButtonColours): { svg: string; width: number; height: number } {
  const width = Math.ceil(textWidth(label, BUTTON.size)) + 2 * BUTTON.padX;
  const height = BUTTON.line + 2 * BUTTON.padY;
  const [fg, bg] = primary ? [colours.foreground, colours.background] : [colours.secondaryForeground, colours.secondaryBackground];
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<rect width="${width}" height="${height}" rx="${BUTTON.radius}" fill="${html(bg)}"/>` +
    `<text x="${width / 2}" y="${height / 2}" dominant-baseline="central" text-anchor="middle" font-family="${html(FONT)}" font-size="${BUTTON.size}" fill="${html(fg)}">${html(label)}</text>` +
    `</svg>`;
  return { svg, width, height };
}

/**
 * A button: a link that runs COMMAND with ARGS, drawn as the panel's button when
 * BUTTONS gives an image of it, else as a flat chip in the button's colours.
 */
export function chip(label: string, command: string, args: unknown[], primary = false, buttons?: ButtonImages): string {
  const href = `command:${command}?${encodeURIComponent(JSON.stringify(args))}`;
  const image = buttons?.(label, primary);
  if (image) return `<a href="${html(href)}" title="${html(label)}"><img src="${html(image.src)}" alt="${html(label)}" width="${image.width}" height="${image.height}"></a>`;
  const [fg, bg] = primary ? ["button-foreground", "button-background"] : ["button-secondaryForeground", "button-secondaryBackground"];
  return `<a href="${html(href)}"><span style="color:var(--vscode-${fg});background-color:var(--vscode-${bg});display:inline-block;border-radius:3px;">&ensp;${html(label)}&ensp;</span></a>`;
}

/** Buttons side by side, 6px apart as in the panel. */
const row = (buttons: string[]) => buttons.filter(Boolean).join("&ensp;");

/** Go to definition and Find references, as on the panel's cards. */
function nav(t: TermEntry, at: HoverPlace, buttons?: ButtonImages): string[] {
  return [
    chip("Go to definition", HOVER_COMMANDS.show, [at.folder, t.id, false], false, buttons),
    chip("Find references", HOVER_COMMANDS.show, [at.folder, t.id, true], false, buttons),
  ];
}

/** The lines after the idea: the other words, then how far they reach, in grey, close together as in the panel. */
function tail(t: TermEntry, spread: Spread | undefined, withWords: boolean): string {
  const others = otherWords(t);
  const places = placesText(spread);
  return [
    ...(withWords && others.length ? [muted(`${otherWordsLabel(t)}: ${others.map(code).join(", ")}`)] : []),
    ...(places ? [muted(text(places))] : []),
  ].join("<br>");
}

/** The head: the number in bold and the pill, smaller as the panel's badge is; then, close under it, the title. */
const head = (key: string, badge: string, title = "") => [key ? `**${key}** <small>${badge}</small>` : `<small>${badge}</small>`, title].filter(Boolean).join("<br>");
const card = (blocks: string[]) => blocks.filter(Boolean).join("\n\n");

/**
 * A term's card: its number and status, its name, idea, other words and reach, then
 * the buttons. An open entry has Settle… where the panel has its box, since a hover
 * has no text box.
 */
export function termHover(t: TermEntry, spread: Spread | undefined, colours: TermColors, at: HoverPlace, buttons?: ButtonImages): string {
  const open = t.status === "open";
  const settle = open ? chip("Settle…", HOVER_COMMANDS.settle, [at.folder, t.id, t.rec, otherWords(t)], true, buttons) : "";
  return card([
    head(`T${t.id}`, pill(open ? OPEN_STATUS : t.status, open ? colours.open : colours.term), `**${text(t.term || t.rec)}**`),
    text(t.idea),
    tail(t, spread, true),
    row([settle, ...nav(t, at, buttons)]),
  ]);
}

/** A retired word's card: the sentence the panel and the hover share, the idea, the term's words and reach, the buttons. */
export function retiredHover(t: TermEntry, matched: string, spread: Spread | undefined, colours: TermColors, at: HoverPlace, buttons?: ButtonImages): string {
  return card([
    head("", pill("retired word", colours.retired)),
    `${code(matched.replace(/\s+/g, " "))} is retired: use **${text(t.term)}** · T${t.id}`,
    text(t.idea),
    tail(t, spread, true),
    row(nav(t, at, buttons)),
  ]);
}

/** A near match's card: what it looks like, the idea, Retire it too on an inflection of a retired word, the buttons. */
export function hintHover(hit: Pick<NearHit, "entry" | "matched" | "word" | "kind">, at: HoverPlace, buttons?: ButtonImages): string {
  const t = hit.entry;
  const retire = canRetire(hit) ? chip(retireTitle(hit), HOVER_COMMANDS.retire, [at.uri, t.id, wordToRetire(hit.matched), at.line], true, buttons) : "";
  return card([
    head(`T${t.id}`, pill(hit.kind === "typo" ? "typo?" : "near match", undefined)),
    text(nearMessage(hit)),
    muted(text(t.idea)),
    retire,
    row(nav(t, at, buttons)),
  ]);
}
