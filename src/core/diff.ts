// What an edit or a write changed, for its expanded row: Claude Code's own patch
// when the result has one (line numbers, three lines of context, a write over a
// file diffed against the old one), else a diff worked out from the input, as for
// an edit that failed or is waiting for permission.
// Kept free of DOM and VS Code so tests run in Node.

import type { EditDiff, DiffHunk } from "./types.ts";

/** The tools whose calls show as diffs. */
export const DIFF_TOOLS = new Set(["Edit", "Write"]);

type Patch = { oldStart?: unknown; newStart?: unknown; lines?: unknown }[];

const str = (v: unknown) => (typeof v === "string" ? v : undefined);

/** The lines of a text, without the empty one after a final newline. */
const linesOf = (text: string) => (text === "" ? [] : text.replace(/\n$/, "").split("\n"));

/** Claude Code's structured result for an Edit or a Write, as a diff; undefined when it has no patch. */
export function patchDiff(tool: string, file: string, result: unknown): EditDiff | undefined {
  if (!DIFF_TOOLS.has(tool) || !result || typeof result !== "object") return undefined;
  const r = result as { type?: unknown; content?: unknown; structuredPatch?: unknown };
  if (tool === "Write" && r.type === "create" && typeof r.content === "string") return { file, created: true, content: r.content, hunks: [] };
  if (!Array.isArray(r.structuredPatch)) return undefined;
  const hunks: DiffHunk[] = (r.structuredPatch as Patch).map((h) => ({
    oldStart: Number(h.oldStart) || 0,
    newStart: Number(h.newStart) || 0,
    lines: Array.isArray(h.lines) ? h.lines.map(String) : [],
  }));
  return { file, hunks };
}

/**
 * A diff from the call's input alone: an edit's old string against its new one,
 * with no line numbers, or the content a write was given.
 */
export function inputDiff(tool: string, input: Record<string, unknown>): EditDiff | undefined {
  const file = str(input.file_path);
  if (file === undefined) return undefined;
  if (tool === "Write") {
    const content = str(input.content);
    return content === undefined ? undefined : { file, content, hunks: [], computed: true };
  }
  if (tool !== "Edit") return undefined;
  const before = str(input.old_string);
  const after = str(input.new_string);
  if (before === undefined || after === undefined) return undefined;
  return { file, hunks: [{ oldStart: 0, newStart: 0, lines: lineDiff(linesOf(before), linesOf(after)) }], computed: true };
}

/** Lines past which the diff is not worked out line by line: all removed, then all added. */
const MAX_CELLS = 4_000_000;

/** A line diff of a against b, each line marked " ", "-" or "+", removals before additions. */
export function lineDiff(a: string[], b: string[]): string[] {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const head = a.slice(0, start).map((l) => ` ${l}`);
  const tail = a.slice(a.length - end).map((l) => ` ${l}`);
  const x = a.slice(start, a.length - end);
  const y = b.slice(start, b.length - end);
  return [...head, ...middle(x, y), ...tail];
}

/** The changed middle, by longest common subsequence. */
function middle(x: string[], y: string[]): string[] {
  if ((x.length + 1) * (y.length + 1) > MAX_CELLS) return [...x.map((l) => `-${l}`), ...y.map((l) => `+${l}`)];
  const w = y.length + 1;
  // lcs[i * w + j]: the longest common subsequence of x[i..] and y[j..].
  const lcs = new Uint32Array((x.length + 1) * w);
  for (let i = x.length - 1; i >= 0; i--) {
    for (let j = y.length - 1; j >= 0; j--) {
      lcs[i * w + j] = x[i] === y[j] ? lcs[(i + 1) * w + j + 1] + 1 : Math.max(lcs[(i + 1) * w + j], lcs[i * w + j + 1]);
    }
  }
  const out: string[] = [];
  const removed: string[] = [];
  const added: string[] = [];
  const flush = () => {
    out.push(...removed.map((l) => `-${l}`), ...added.map((l) => `+${l}`));
    removed.length = added.length = 0;
  };
  let i = 0;
  let j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      flush();
      out.push(` ${x[i]}`);
      i++;
      j++;
    } else if (j >= y.length || (i < x.length && lcs[(i + 1) * w + j] >= lcs[i * w + j + 1])) removed.push(x[i++]);
    else added.push(y[j++]);
  }
  flush();
  return out;
}

/** How many lines a diff adds and removes; a new file's lines all count as added. */
export function diffCounts(diff: EditDiff): { added: number; removed: number } {
  if (diff.content !== undefined) return { added: diff.created ? linesOf(diff.content).length : 0, removed: 0 };
  let added = 0;
  let removed = 0;
  for (const h of diff.hunks) {
    for (const l of h.lines) {
      if (l.startsWith("+")) added++;
      else if (l.startsWith("-")) removed++;
    }
  }
  return { added, removed };
}

/** The language a file's code is coloured as: its extension, or its name when it has none. */
export function fileLanguage(file: string): string {
  const name = file.split(/[\\/]/).pop()?.toLowerCase() ?? "";
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1) : name;
}

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * A diff's lines as HTML, for a `pre`: one line each, marked added or removed,
 * numbered as Claude Code numbers them (a removed line by the old file, the rest by
 * the new), with hunks apart. `colour` colours code in the file's language, a line
 * of HTML per line, or returns "" to leave it plain. `plain` says whether any of it
 * was left plain, so the page can draw it again once the grammar is in.
 */
export function diffHtml(diff: EditDiff, colour: (code: string, lang: string) => string): { html: string; plain: boolean } {
  const lang = fileLanguage(diff.file);
  const numbered = !diff.computed;
  let plain = false;
  /** The lines as HTML: coloured as one run of code, so a line inside a comment or a string colours right. */
  const coloured = (lines: string[]): string[] => {
    const html = lines.length ? colour(lines.join("\n"), lang) : "";
    if (!html) {
      if (lines.length) plain = true;
      return lines.map(escapeHtml);
    }
    const out = html.replace(/\n$/, "").split("\n");
    return out.length === lines.length ? out : lines.map(escapeHtml);
  };
  const width = Math.max(1, ...diff.hunks.map((h) => String(Math.max(h.oldStart, h.newStart) + h.lines.length).length));
  const rows: string[] = [];
  diff.hunks.forEach((h, n) => {
    if (n > 0) rows.push(`<span class="dl gap">${numbered ? `<span class="ln">${" ".repeat(width)}</span>` : ""}  ⋯</span>`);
    // The old side (unchanged and removed lines) and the new (unchanged and added), each coloured whole.
    const old = coloured(h.lines.filter((l) => !l.startsWith("+")).map((l) => l.slice(1)));
    const now = coloured(h.lines.filter((l) => !l.startsWith("-")).map((l) => l.slice(1)));
    let o = 0;
    let a = 0;
    for (const line of h.lines) {
      const sign = line[0] === "+" || line[0] === "-" ? line[0] : " ";
      const code = sign === "-" ? old[o] : now[a];
      const number = sign === "-" ? h.oldStart + o : h.newStart + a;
      if (sign !== "+") o++;
      if (sign !== "-") a++;
      const kind = sign === "+" ? " add" : sign === "-" ? " del" : "";
      const ln = numbered ? `<span class="ln">${String(number).padStart(width)}</span>` : "";
      rows.push(`<span class="dl${kind}">${ln}<span class="sign">${sign}</span>${code}</span>`);
    }
  });
  return { html: rows.join(""), plain };
}
