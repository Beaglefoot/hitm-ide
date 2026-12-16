// References inside a ```mermaid fence: a box names its term as [[hover card]] (or
// [[T1]]) in its label, and the drawn diagram shows the name with the term's hover
// card. Mermaid only sees text, so each reference goes in as its label between
// invisible marks that carry its number; once Mermaid has drawn the diagram, the page
// finds the marks in the drawn text, wraps what they enclose in a reference and drops
// them. The marks survive wherever Mermaid puts the text: an HTML label, an SVG
// <text> split into one <tspan> per word, any diagram type.
// Runs in the webview; kept free of DOM so tests run in Node.

/** Opens a reference: followed by its number in BIT_0/BIT_1, then its label. */
export const REF_START = "\u2063";
/** Closes a reference. */
export const REF_END = "\u2064";
// Invisible operators, default-ignorable, so they take no width when Mermaid measures a label.
const BIT_0 = "\u2061";
const BIT_1 = "\u2062";
const MARKS = /[\u2061-\u2064]/g;

/**
 * [[…]] in a diagram's source. Not directly after a word: A[[Load]] is Mermaid's own
 * subroutine box, with "Load" as its label.
 */
export const WIKI_IN_DIAGRAM = /(?<![\p{L}\p{N}_])\[\[([^\[\]\n]{1,80})\]\]/gu;

/** Characters that end or change a label in Mermaid's syntax, as Mermaid's entity codes. */
function mermaidText(text: string): string {
  return text.replace(/[#"<>&\[\](){}|;]/g, (c) => `#${c.charCodeAt(0)};`);
}

function encode(n: number): string {
  return n.toString(2).replace(/[01]/g, (b) => (b === "0" ? BIT_0 : BIT_1));
}

export interface BoundDiagram<R> {
  /** The source to draw, each reference as its marked label. */
  source: string;
  /** The references, by the number their marks carry. */
  refs: R[];
}

/**
 * Replaces each [[…]] in a diagram's source with its label between marks. `resolve`
 * gives the reference and the label to show: a term's name for [[T1]]. A label other
 * than what was written is escaped for Mermaid; what was written already fit there.
 */
export function bindDiagram<R>(source: string, resolve: (inner: string) => { ref: R; label: string }): BoundDiagram<R> {
  const refs: R[] = [];
  const out = source.replace(WIKI_IN_DIAGRAM, (_whole, inner: string) => {
    const { ref, label } = resolve(inner);
    const text = label === inner.trim() ? label : mermaidText(label);
    refs.push(ref);
    return `${REF_START}${encode(refs.length - 1)}${text}${REF_END}`;
  });
  return { source: out, refs };
}

/** A piece of one drawn text node: plain, or part of reference `ref`. */
export interface Piece {
  text: string;
  ref?: number;
}

/**
 * Splits drawn text nodes, in document order, into plain text and the text of each
 * reference, with the marks dropped. A reference may span nodes, as when Mermaid puts
 * each word in its own <tspan>; each node's share becomes its own piece.
 */
export function splitMarked(texts: string[]): Piece[][] {
  let open: number | undefined;
  return texts.map((text) => {
    const pieces: Piece[] = [];
    let i = 0;
    const push = (to: number) => {
      const part = text.slice(i, to).replace(MARKS, "");
      if (part) pieces.push(open === undefined ? { text: part } : { text: part, ref: open });
    };
    while (i < text.length) {
      const start = text.indexOf(REF_START, i);
      const end = text.indexOf(REF_END, i);
      if (open !== undefined && end >= 0 && (start < 0 || end < start)) {
        push(end);
        open = undefined;
        i = end + 1;
      } else if (start >= 0) {
        push(start);
        let j = start + 1;
        let bits = "";
        while (text[j] === BIT_0 || text[j] === BIT_1) bits += text[j++] === BIT_0 ? "0" : "1";
        open = bits ? parseInt(bits, 2) : undefined;
        i = j;
      } else {
        push(text.length);
        i = text.length;
      }
    }
    return pieces;
  });
}
