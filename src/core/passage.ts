// Finding the passage a side discussion is about in the rendered entry it was
// selected in. The quote is the selection's text, which can cross term links, inline
// code and paragraphs; the entry is a run of text nodes. Whitespace is ignored on both
// sides, since the selection puts line breaks between blocks that the text nodes do
// not have. Free of Node and VS Code: the page imports it.

/** A place in the text nodes: which node, and the offset in it. */
export interface TextPoint {
  node: number;
  offset: number;
}

/**
 * Where the quote starts and ends (end is exclusive) in the texts taken in order, or
 * undefined when it is not there.
 */
export function findPassage(texts: string[], quote: string): { start: TextPoint; end: TextPoint } | undefined {
  const wanted = quote.replace(/\s+/g, "");
  if (!wanted) return undefined;
  let compact = "";
  const points: TextPoint[] = [];
  texts.forEach((text, node) => {
    for (let offset = 0; offset < text.length; offset++) {
      if (/\s/.test(text[offset])) continue;
      compact += text[offset];
      points.push({ node, offset });
    }
  });
  const at = compact.indexOf(wanted);
  if (at < 0) return undefined;
  const last = points[at + wanted.length - 1];
  return { start: points[at], end: { node: last.node, offset: last.offset + 1 } };
}
