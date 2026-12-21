// The panel's term cards (webview/cards.ts) drawn for VS Code's editor hover, so a
// term's card looks the same in a document and in the conversation panel. A hover
// takes only a checked subset of HTML: spans styled with a colour, a background
// colour (hex or a theme colour), inline-block and a border radius, and links,
// `command:` ones when trusted. So the card is the same blocks in the same order,
// with the same words: a status pill with a tinted fill (as the panel's badges
// have), grey secondary lines, and its buttons as chips that run commands.
// VS Code's client draws these; other editors get the server's plain Markdown.
// Free of VS Code, so tests run in Node.

import { moreText, nameKind, shownCodeNames, type CodeName } from "./codeNames.ts";
import { canRetire, type NearHit, nearMessage, retireTitle, wordToRetire } from "./nearMatch.ts";
import { OPEN_STATUS, otherWords, otherWordsLabel, placesText, type Spread } from "./termMatch.ts";
import type { TermColors } from "./theme.ts";
import { SHOWN_CHILDREN, statusClass } from "./tickets.ts";
import { DECISIONS_DIR, isDecisionKey } from "./documents.ts";
import { NO_ORIGIN } from "./origin.ts";
import type { DocItem, Origin, TermEntry, TicketCard } from "./types.ts";

/** The commands a card's chips run, by what they do. */
export const HOVER_COMMANDS = {
  show: "hitm.showTerm",
  settle: "hitm.settleTerm",
  rename: "hitm.renameTerm",
  retire: "hitm.terms.retireToo",
  fetchTicket: "hitm.fetchTicket",
  listChildren: "hitm.listTicketChildren",
  ticketGraph: "hitm.showTicketGraph",
  openCodeName: "hitm.openCodeName",
  origin: "hitm.goToOrigin",
  showRef: "hitm.showRef",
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

/**
 * A pill: LABEL in COLOUR on a tint of it, rounded, as the panel's badges: drawn as
 * an image when IMAGES can, since a span takes no padding; else a span with spaces
 * for padding. A colour that is not hex leaves it grey.
 */
export function pill(label: string, colour: string | undefined, images?: CardImages): string {
  const image = images?.pill(label, hex(colour));
  if (image) return `<img src="${html(image.src)}" alt="${html(label)}" width="${image.width}" height="${image.height}" align="absmiddle">`;
  const c = hex(colour);
  const style = c ? `color:${c};background-color:${c}${TINT};` : `color:${MUTED};background-color:${GREY}${TINT};`;
  return `<small><span style="${style}display:inline-block;border-radius:9px;">&nbsp;&nbsp;${html(label)}&nbsp;&nbsp;</span></small>`;
}

const muted = (inner: string) => `<span style="color:${MUTED};">${inner}</span>`;

/** An image for the card, with its size; undefined leaves the span instead. */
export type CardImage = { src: string; width: number; height: number } | undefined;

/** The parts of a card a hover can only draw as the panel does with an image: its buttons and its pill. */
export interface CardImages {
  button(label: string, primary: boolean): CardImage;
  /** COLOUR is the pill's hex colour; undefined is the muted grey. */
  pill(label: string, colour: string | undefined): CardImage;
}

/**
 * The colours and font the panel's cards are drawn with, as VS Code gives them to
 * the panel's page, which sends them; or from the theme until it does.
 */
export interface CardLook {
  background: string;
  foreground: string;
  secondaryBackground: string;
  secondaryForeground: string;
  /** The grey of secondary text and a muted pill: descriptionForeground. */
  muted: string;
  /** The UI font, `--vscode-font-family`. */
  font: string;
  /** How wide each of MEASURED's labels is in that font, by `size:label`, as the page measures it. */
  widths?: Record<string, number>;
}

/** The UI font where none is known. */
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, Ubuntu, sans-serif";

/**
 * VS Code's own colours, where the theme names none: a secondary button's text is
 * the window's `foreground`, and its fill `list.hoverBackground`.
 */
export function defaultLook(dark: boolean): CardLook {
  return dark
    ? { background: "#0e639c", foreground: "#ffffff", secondaryBackground: "#2a2d2e", secondaryForeground: "#cccccc", muted: "#9d9d9d", font: FONT }
    : { background: "#007acc", foreground: "#ffffff", secondaryBackground: "#f0f0f0", secondaryForeground: "#616161", muted: "#717171", font: FONT };
}

/**
 * The buttons' colours from a theme file's COLORS, as VS Code fills in those it
 * leaves out, so the editor's cards match the panel before a panel reports its
 * look: a secondary button's text falls back to `foreground` and its fill to
 * `list.hoverBackground`, then to VS Code's defaults.
 */
export function themeLook(colors: Record<string, string>, dark: boolean): CardLook {
  const base = defaultLook(dark);
  return {
    ...base,
    background: colors["button.background"] ?? base.background,
    foreground: colors["button.foreground"] ?? base.foreground,
    secondaryBackground: colors["button.secondaryBackground"] ?? colors["list.hoverBackground"] ?? base.secondaryBackground,
    secondaryForeground: colors["button.secondaryForeground"] ?? colors.foreground ?? base.secondaryForeground,
    muted: colors.descriptionForeground ?? base.muted,
  };
}

/** The panel's button, in its card: 12px text, 4px by 14px padding, a 3px radius. */
const BUTTON = { size: 12, padX: 14, padY: 4, line: 16, radius: 3 };
/**
 * The panel's badge: 11px text, 1px by 7px padding, rounded ends. LIFT raises it
 * by that many pixels in its image: centred (absmiddle) on the text beside it, an
 * image meets the middle of lowercase letters, below the middle of the capitals
 * and digits of a number like `T6`, which the panel's card centres it on.
 */
export const PILL = { size: 11, padX: 7, padY: 1, line: 15, lift: 1.5 };

/** The labels the page measures in its font, so images fit them: the pills' and the buttons'. */
export const MEASURED: Array<[number, string]> = [
  ...["settled", OPEN_STATUS, "retired word", "near match", "typo?"].map((l): [number, string] => [PILL.size, l]),
  ...["section", "done", "to do", "not found", "file", "ticket", "issue"].map((l): [number, string] => [PILL.size, l]),
  ...["Go to definition", "Find references", "Settle…", "Rename…", "Open", "Go to origin"].map((l): [number, string] => [BUTTON.size, l]),
];

/** An estimate falls short on some labels; this much more keeps the padding. */
const ESTIMATE_MARGIN = 1.1;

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

/** LABEL centred on a rounded rectangle, as an SVG image, as wide as the page measured it, else as estimated. */
function labelSvg(label: string, size: number, padX: number, height: number, radius: number, fg: string, bg: string, look: CardLook, lift = 0) {
  const font = look.font;
  const measured = look.widths?.[`${size}:${label}`];
  const width = Math.ceil(measured ?? textWidth(label, size) * ESTIMATE_MARGIN) + 2 * padX;
  // Raised by LIFT: the image is taller by twice that, the space left clear below.
  const box = height + 2 * lift;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${box}" viewBox="0 0 ${width} ${box}">` +
    `<rect width="${width}" height="${height}" rx="${radius}" fill="${html(bg)}"/>` +
    `<text x="${width / 2}" y="${height / 2}" dominant-baseline="central" text-anchor="middle" font-family="${html(font)}" font-size="${size}" fill="${html(fg)}">${html(label)}</text>` +
    `</svg>`;
  return { svg, width, height: box };
}

/** The panel's button as an SVG image: LABEL in the button's colours and the UI font. */
export function buttonSvg(label: string, primary: boolean, look: CardLook): { svg: string; width: number; height: number } {
  const [fg, bg] = primary ? [look.foreground, look.background] : [look.secondaryForeground, look.secondaryBackground];
  return labelSvg(label, BUTTON.size, BUTTON.padX, BUTTON.line + 2 * BUTTON.padY, BUTTON.radius, fg, bg, look);
}

/** The panel's badge as an SVG image: LABEL in COLOUR (the muted grey when undefined) on an 18% tint of it. */
export function pillSvg(label: string, colour: string | undefined, look: CardLook): { svg: string; width: number; height: number } {
  const fg = hex(colour) ?? hex(look.muted) ?? GREY;
  const height = PILL.line + 2 * PILL.padY;
  return labelSvg(label, PILL.size, PILL.padX, height, height / 2, fg, `${fg}${TINT}`, look, PILL.lift);
}

/**
 * A button: a link that runs COMMAND with ARGS, drawn as the panel's button when
 * BUTTONS gives an image of it, else as a flat chip in the button's colours.
 */
export function chip(label: string, command: string, args: unknown[], primary = false, images?: CardImages): string {
  const href = `command:${command}?${encodeURIComponent(JSON.stringify(args))}`;
  const image = images?.button(label, primary);
  if (image) return `<a href="${html(href)}" title="${html(label)}"><img src="${html(image.src)}" alt="${html(label)}" width="${image.width}" height="${image.height}"></a>`;
  const [fg, bg] = primary ? ["button-foreground", "button-background"] : ["button-secondaryForeground", "button-secondaryBackground"];
  return `<a href="${html(href)}"><span style="color:var(--vscode-${fg});background-color:var(--vscode-${bg});display:inline-block;border-radius:3px;">&ensp;${html(label)}&ensp;</span></a>`;
}

/** A button that follows a link (a tracker's page, a file) rather than running a command. */
function linkChip(label: string, href: string, primary = false, images?: CardImages): string {
  const image = images?.button(label, primary);
  if (image) return `<a href="${html(href)}" title="${html(label)}"><img src="${html(image.src)}" alt="${html(label)}" width="${image.width}" height="${image.height}"></a>`;
  const [fg, bg] = primary ? ["button-foreground", "button-background"] : ["button-secondaryForeground", "button-secondaryBackground"];
  return `<a href="${html(href)}"><span style="color:var(--vscode-${fg});background-color:var(--vscode-${bg});display:inline-block;border-radius:3px;">&ensp;${html(label)}&ensp;</span></a>`;
}

/** Go to origin (P41), when the card's item records where it came from. */
const originChip = (o: Origin | undefined, images?: CardImages) => (o ? chip("Go to origin", HOVER_COMMANDS.origin, [o], false, images) : "");

/** Without an origin, the muted line above the buttons saying why (P41). */
const noOrigin = (o: Origin | undefined, why: string) => (o ? "" : muted(text(why)));

/** Buttons side by side, 6px apart as in the panel. */
const row = (buttons: string[]) => buttons.filter(Boolean).join("&ensp;");

/** Go to definition and Find references, as on the panel's cards. */
function nav(t: TermEntry, at: HoverPlace, images?: CardImages): string[] {
  return [
    chip("Go to definition", HOVER_COMMANDS.show, [at.folder, t.id, false], false, images),
    chip("Find references", HOVER_COMMANDS.show, [at.folder, t.id, true], false, images),
  ];
}

/**
 * The code names that hold the entry's words (P93): the first few, each in its
 * word's colour and a link to its declaration, then how many more Find references
 * lists.
 */
function codeNamesLine(t: TermEntry, names: CodeName[] | undefined, colours: TermColors): string {
  const { shown, more } = shownCodeNames(names);
  if (!shown.length) return "";
  const link = (n: CodeName) => {
    const colour = hex(colours[nameKind(t, n)]);
    const href = `command:${HOVER_COMMANDS.openCodeName}?${encodeURIComponent(JSON.stringify([n.path, n.line, n.character]))}`;
    const name = colour ? `<span style="color:${colour};">${html(n.name)}</span>` : html(n.name);
    return `<a href="${html(href)}" title="${html(`${n.kind} in ${n.path}:${n.line + 1}`)}">${name}</a>`;
  };
  return muted(`Code names: ${shown.map(link).join(", ")}${more ? ` ${moreText(more)}` : ""}`);
}

/** The lines after the idea: the other words, how far they reach, then its code names, close together as in the panel. */
function tail(t: TermEntry, spread: Spread | undefined, withWords: boolean, names: CodeName[] | undefined, colours: TermColors): string {
  const others = otherWords(t);
  const places = placesText(spread);
  return [
    ...(withWords && others.length ? [muted(`${otherWordsLabel(t)}: ${others.map(code).join(", ")}`)] : []),
    ...(places ? [muted(text(places))] : []),
    codeNamesLine(t, names, colours),
  ]
    .filter(Boolean)
    .join("<br>");
}

/** The head: the number in bold and the pill, smaller as the panel's badge is; then, close under it, the title. */
const head = (key: string, badge: string, title = "") => [key ? `**${key}** ${badge}` : badge, title].filter(Boolean).join("<br>");
const card = (blocks: string[]) => blocks.filter(Boolean).join("\n\n");

/**
 * A term's card: its number and status, its name, idea, other words and reach, then
 * the buttons. An open entry has Settle… where the panel has its box, since a hover
 * has no text box.
 */
export function termHover(t: TermEntry, spread: Spread | undefined, colours: TermColors, at: HoverPlace, images?: CardImages, names?: CodeName[]): string {
  const open = t.status === "open";
  const settle = open ? chip("Settle…", HOVER_COMMANDS.settle, [at.folder, t.id, t.rec, otherWords(t)], true, images) : "";
  // P28: a settled term is renamed from its card too, as F2 on one of its places does.
  const rename = t.status === "settled" ? chip("Rename…", HOVER_COMMANDS.rename, [at.folder, t.id, t.term], false, images) : "";
  return card([
    head(`T${t.id}`, pill(open ? OPEN_STATUS : t.status, open ? colours.open : colours.term, images), `**${text(t.term || t.rec)}**`),
    text(t.idea),
    tail(t, spread, true, names, colours),
    noOrigin(t.origin, NO_ORIGIN.term),
    row([settle, ...nav(t, at, images), rename, originChip(t.origin, images)]),
  ]);
}

/** A retired word's card: the sentence the panel and the hover share, the idea, the term's words and reach, the buttons. */
export function retiredHover(t: TermEntry, matched: string, spread: Spread | undefined, colours: TermColors, at: HoverPlace, images?: CardImages, names?: CodeName[]): string {
  return card([
    head("", pill("retired word", colours.retired, images)),
    `${code(matched.replace(/\s+/g, " "))} is retired: use **${text(t.term)}** · T${t.id}`,
    text(t.idea),
    tail(t, spread, true, names, colours),
    noOrigin(t.origin, NO_ORIGIN.term),
    row([...nav(t, at, images), originChip(t.origin, images)]),
  ]);
}

/** A near match's card: what it looks like, the idea, Retire it too on an inflection of a retired word, the buttons. */
export function hintHover(hit: Pick<NearHit, "entry" | "matched" | "word" | "kind">, at: HoverPlace, images?: CardImages): string {
  const t = hit.entry;
  const retire = canRetire(hit) ? chip(retireTitle(hit), HOVER_COMMANDS.retire, [at.uri, t.id, wordToRetire(hit.matched), at.line], true, images) : "";
  return card([
    head(`T${t.id}`, pill(hit.kind === "typo" ? "typo?" : "near match", undefined, images)),
    text(nearMessage(hit)),
    muted(text(t.idea)),
    retire,
    noOrigin(t.origin, NO_ORIGIN.term),
    row([...nav(t, at, images), originChip(t.origin, images)]),
  ]);
}

/**
 * What the terms server says is under a hover that is not a term word (P68): a
 * document reference, one no file defines, a ticket or issue, or a file.
 */
export type RefAt =
  /** For a decision, REPLACEDBY is the one that replaced it, when its file exists. */
  | { kind: "document"; item: DocItem; needs: Array<{ key: string; item?: DocItem }>; replacedBy?: DocItem }
  | { kind: "missing"; key: string; lookedIn: string[] }
  /** ROOT is the folder whose `.claude/tickets/` holds its record, for the card's buttons. */
  | { kind: "ticket"; key: string; label: string; root: string; url?: string; card?: TicketCard }
  /** LABEL is the file as the card names it: its path in the project, else its full path. */
  | { kind: "file"; path: string; label: string; line?: number };

/**
 * What a ticket's buttons need from the extension, which fetches: what they cost,
 * whether a fetch or a listing is under way, and whether it has links to graph.
 */
export interface TicketActions {
  fetchCost: string;
  /** For an epic whose children can be listed. */
  listCost?: string;
  fetching: boolean;
  listing: boolean;
  linked: boolean;
}

/** The panel's colours for states, as hex where the theme gives them: done, to do, missing, active. */
export interface StateColours {
  ok?: string;
  warn?: string;
  error?: string;
  link?: string;
}

/**
 * A link that opens PATH at LINE in the editor, as a hover may follow it. Built by
 * hand, since the panel's page bundles this file and has no Node.
 */
export function fileHref(path: string, line?: number): string {
  const parts = path.replace(/\\/g, "/").split("/").map(encodeURIComponent).join("/");
  return `file://${parts.startsWith("/") ? "" : "/"}${parts}${line ? `#L${line}` : ""}`;
}

/** A document's text: `code` as code, links as their text, the rest as written. */
const docText = (value: string) =>
  value
    .replace(/\[([^\]\n]*)\]\([^)\n]*\)/g, "$1")
    .split(/(`[^`\n]+`)/)
    .map((part) => (/^`[^`\n]+`$/.test(part) ? code(part.slice(1, -1)) : text(part)))
    .join("");

const fileLink = (at: { file: string; path: string; line: number }) => `[${text(`${at.file}:${at.line}`)}](${fileHref(at.path, at.line)})`;

const donePill = (done: boolean, c: StateColours, images?: CardImages) => pill(done ? "done" : "to do", done ? c.ok : c.warn, images);

/** What an item needs, each by its key, text and whether it is done; then whether it is ready. */
function needsLines(item: DocItem, needs: Array<{ key: string; item?: DocItem }>, c: StateColours, images?: CardImages): string[] {
  if (!needs.length) return [];
  const rows = needs.map(({ key, item: need }) =>
    need
      ? `[${text(key)}](${fileHref(need.path, need.line)}) ${docText(need.text)}${need.done === undefined ? "" : ` ${donePill(need.done, c, images)}`}`
      : `${text(key)} ${pill("not found", c.error, images)}`,
  );
  const out = [muted("Needs:"), rows.map((r) => `- ${r}`).join("\n")];
  if (item.done === false) {
    const waiting = needs.filter(({ item: need }) => !need?.done).map(({ key }) => text(key));
    out.push(waiting.length ? muted(`Waits for ${waiting.join(", ")}.`) : "**Ready**: everything it needs is done.");
  }
  return out;
}

/**
 * A reference's card as the panel draws it: a document reference's item, what it
 * needs and where it is; a ticket's record; a file. The panel's "Click to open" is
 * an Open button here, since a click in the editor places the cursor. A ticket has
 * none: the editor's own line for its link, which the server sends, opens it.
 */
export function refHover(at: RefAt, c: StateColours, images?: CardImages, actions?: TicketActions): string {
  if (at.kind === "document" && at.item.decision) {
    const item = at.item;
    const d = item.decision!;
    const active = d.status.toLowerCase() === "active";
    const pills = [pill(d.replaced ? "replaced" : d.status, d.replaced ? c.warn : active ? c.ok : undefined, images), d.topic ? pill(d.topic, undefined, images) : ""].filter(Boolean).join(" ");
    return card([
      head(text(`ADR ${d.id}`), pills, `**${docText(item.text)}**`),
      d.date ? muted(`Decided ${text(d.date)}.`) : "",
      item.context ? docText(item.context) : "",
      replacedLine(d, at.replacedBy, c, images),
      item.also?.length ? muted(`The same id is in ${item.also.map(fileLink).join(", ")}: one needs a new id.`) : "",
      noOrigin(d.origin, NO_ORIGIN.decision),
      row([linkChip("Open", fileHref(item.path, item.line), false, images), referencesChip("document", item.key, folderOf(item.path), images), originChip(d.origin, images)]),
    ]);
  }
  if (at.kind === "document") {
    const item = at.item;
    const heading = item.key.includes("#");
    const pills = [item.done === undefined ? "" : donePill(item.done, c, images), pill(heading ? "section" : item.file, undefined, images)].filter(Boolean).join(" ");
    return card([
      head(text(heading ? item.file : item.key), pills, `**${docText(item.text)}**`),
      heading ? (item.context ? muted(docText(item.context)) : "") : item.context ? muted(`Under ${docText(item.context)}`) : "",
      ...needsLines(item, at.needs, c, images),
      item.also?.length ? muted(`Also defined in ${item.also.map(fileLink).join(", ")}.`) : "",
      row([linkChip("Open", fileHref(item.path, item.line), false, images), referencesChip("document", item.key, folderOf(item.path), images)]),
    ]);
  }
  if (at.kind === "missing") {
    if (isDecisionKey(at.key)) return `No decision **ADR ${text(at.key.slice(4))}** in ${text(DECISIONS_DIR)}.`;
    const hash = at.key.indexOf("#");
    const what = hash >= 0 ? `No heading **#${text(at.key.slice(hash + 1))}**` : `No item **${text(at.key)}**`;
    return `${what} in ${at.lookedIn.length ? at.lookedIn.map(text).join(" or ") : "the project's Markdown files"}.`;
  }
  if (at.kind === "file") {
    return card([pill("file", undefined, images), code(`${at.label}${at.line ? `:${at.line}` : ""}`), linkChip("Open", fileHref(at.path, at.line), false, images)]);
  }
  const t = at.card;
  const status = t?.status ? statusClass(t.status.value) : undefined;
  const statusColour = status === "done" ? c.ok : status === "active" ? c.link : undefined;
  const pills = [
    pill(t?.type?.value ?? (at.key.includes("/") ? "issue" : "ticket"), undefined, images),
    t?.status ? pill(t.status.value, statusColour, images) : "",
    t?.missing ? pill("not found", c.error, images) : "",
  ]
    .filter(Boolean)
    .join(" ");
  const links = t?.links.slice(0, 8) ?? [];
  return card([
    head(text(at.label), pills, t?.title ? `**${text(t.title.value)}**` : ""),
    t?.gist ? text(t.gist) : "",
    t?.missing ? muted("The tracker has no such ticket.") : actions?.fetching ? muted("Fetching…") : t?.status ? "" : muted("Not fetched yet."),
    links.length
      ? links.map((l) => `- ${muted(text(l.kind))} ${text(l.label ?? l.key)}`).join("\n") + (t!.links.length > links.length ? `\n- ${muted(`and ${t!.links.length - links.length} more`)}` : "")
      : "",
    childrenBlock(t, actions),
    t?.cited ? muted(`Cited in ${t.cited} ${t.cited === 1 ? "place" : "places"}.`) : "",
    t ? noOrigin(t.origin, NO_ORIGIN.ticket) : "",
    actions ? row(ticketButtons(at as Extract<RefAt, { kind: "ticket" }>, actions, images)) : "",
  ]);
}

/** An epic's listed children, as the panel's card lists them; or that they are being listed. */
function childrenBlock(t: TicketCard | undefined, actions?: TicketActions): string {
  if (!t?.childrenListed) return actions?.listing ? muted("Listing children…") : "";
  const kids = t.children ?? [];
  const all = Math.max(t.childrenTotal ?? 0, kids.length);
  const shown = kids.slice(0, SHOWN_CHILDREN);
  const head = muted(`${all ? `${all} ${all === 1 ? "child" : "children"}` : "No children"}${all > kids.length ? `; the first ${kids.length} kept` : ""}.`);
  const rows = shown.map((k) => `- ${text(k.label ?? k.key)}`);
  if (all > shown.length) rows.push(`- ${muted(`and ${all - shown.length} more`)}`);
  return [head, ...(rows.length ? [rows.join("\n")] : [])].join("\n\n");
}

/**
 * The panel's ticket buttons: Fetch (Fetch again once fetched) with its cost,
 * List children for an epic, Show graph when it has links. Open is the editor's
 * own line for the ticket's link, so it is not repeated here.
 */
function ticketButtons(at: Extract<RefAt, { kind: "ticket" }>, a: TicketActions, images?: CardImages): string[] {
  const t = at.card;
  const out: string[] = [];
  if (!a.fetching) out.push(chip(`${t?.fetched ? "Fetch again" : "Fetch"} · ${a.fetchCost}`, HOVER_COMMANDS.fetchTicket, [at.root, at.key], true, images));
  if (a.listCost && !a.listing && !t?.missing) {
    out.push(chip(`${t?.childrenListed ? "List children again" : "List children"} · ${a.listCost}`, HOVER_COMMANDS.listChildren, [at.root, at.key], false, images));
  }
  if (a.linked) out.push(chip("Show graph", HOVER_COMMANDS.ticketGraph, [at.root, at.key], false, images));
  out.push(referencesChip("ticket", at.key, at.root, images));
  if (t?.origin) out.push(originChip(t.origin, images));
  return out;
}

/**
 * Find references on an ADR's, a document item's or a ticket's card (P40), as the
 * panel's card has it; Open is its Go to definition here. FOLDER names the project.
 */
function referencesChip(kind: "document" | "ticket", key: string, folder: string, images?: CardImages): string {
  return chip("Find references", HOVER_COMMANDS.showRef, [folder, kind, key, true], false, images);
}

/** The folder a file is in, which names its project. */
const folderOf = (path: string) => path.slice(0, Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")));

/** What replaced a decision: its id, a click opening it, and its title; or that no file has it. */
function replacedLine(d: NonNullable<DocItem["decision"]>, by: DocItem | undefined, c: StateColours, images?: CardImages): string {
  if (!d.replaced) return "";
  if (!d.replacedBy) return muted(text(d.status));
  if (!by) return `Replaced by ADR ${text(d.replacedBy)} ${pill("not found", c.error, images)}`;
  return `Replaced by [ADR ${text(d.replacedBy)}](${fileHref(by.path, by.line)}) ${docText(by.text)}`;
}

/** A reference's card as plain Markdown, for an editor that draws the server's hover as it comes. */
export function refMarkdown(at: RefAt): string {
  if (at.kind === "document" && at.item.decision) {
    const item = at.item;
    const d = item.decision!;
    return card([
      `**ADR ${text(d.id)}** · ${text(d.replaced ? "replaced" : d.status)}${d.topic ? ` · ${text(d.topic)}` : ""}`,
      `**${docText(item.text)}**`,
      d.date ? `Decided ${text(d.date)}.` : "",
      item.context ? docText(item.context) : "",
      d.replaced ? (d.replacedBy ? `Replaced by ADR ${text(d.replacedBy)}${at.replacedBy ? ` ${docText(at.replacedBy.text)}` : " (not found)"}` : text(d.status)) : "",
      fileLink(item),
    ]);
  }
  if (at.kind === "document") {
    const item = at.item;
    const heading = item.key.includes("#");
    const state = item.done === undefined ? "" : ` · ${item.done ? "done" : "to do"}`;
    const needs = at.needs.map(({ key, item: n }) => `- ${text(key)} ${n ? `${docText(n.text)}${n.done === undefined ? "" : ` (${n.done ? "done" : "to do"})`}` : "(not found)"}`);
    return card([
      `**${text(heading ? item.file : item.key)}**${state} · ${text(heading ? "section" : item.file)}`,
      `**${docText(item.text)}**`,
      item.context ? (heading ? docText(item.context) : `Under ${docText(item.context)}`) : "",
      needs.length ? `Needs:\n${needs.join("\n")}` : "",
      fileLink(item),
    ]);
  }
  if (at.kind === "missing") return refHover(at, {});
  if (at.kind === "file") return `\`${at.label}${at.line ? `:${at.line}` : ""}\` · [Open](${fileHref(at.path, at.line)})`;
  const t = at.card;
  return card([
    `**${text(at.label)}**${t?.status ? ` · ${text(t.status.value)}` : ""}`,
    t?.title ? `**${text(t.title.value)}**` : "",
    t?.gist ? text(t.gist) : "",
    t?.status || t?.missing ? "" : "Not fetched yet.",
    at.url ? `[Open](${at.url})` : "",
  ]);
}
