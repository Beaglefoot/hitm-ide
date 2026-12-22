// What `places search --json` prints, read as it arrives: a matching message a line.

/** A message of the project's conversations that holds the text searched for. */
export interface SearchHit {
  session: string;
  /** The transcript entry's uuid, which opens the panel at it. */
  message: string;
  /** Its number and who wrote it, as the index labels it: `M4 (you)`, `S1.M2 (Claude)`. */
  label: string;
  who: string;
  /** The line of the message that matched, from 1, and the column the text starts at. */
  line: number;
  column: number;
  /** That line, clipped around the match. */
  text: string;
  /** When the transcript last changed, in ms. */
  modified: number;
}

/** A hit from one line of output, or undefined for a line that is not one. */
export function parseHit(line: string): SearchHit | undefined {
  try {
    const h = JSON.parse(line) as Partial<SearchHit>;
    if (typeof h.session !== "string" || typeof h.message !== "string" || typeof h.label !== "string") return undefined;
    return { session: h.session, message: h.message, label: h.label, who: h.who ?? "", line: h.line ?? 1, column: h.column ?? 0, text: h.text ?? "", modified: h.modified ?? 0 };
  } catch {
    return undefined;
  }
}

/** Splits output that arrives in chunks into whole lines, holding a line until its end comes. */
export function lineSplitter(onLine: (line: string) => void): { push(chunk: string): void; end(): void } {
  let held = "";
  return {
    push(chunk) {
      const lines = (held + chunk).split("\n");
      held = lines.pop() ?? "";
      for (const l of lines) if (l.trim()) onLine(l);
    },
    end() {
      if (held.trim()) onLine(held);
      held = "";
    },
  };
}

/** The side discussion and message number of a hit in one, from its label: `S1.M2 (you)`. */
export function sideOfHit(h: SearchHit): { side: number; n: number } | undefined {
  const m = h.label.match(/^S(\d+)\.M(\d+)\b/);
  return m ? { side: Number(m[1]), n: Number(m[2]) } : undefined;
}

/** ADR 20261218-170554: where a hit is, as a place in a conversation shows it: `cdf890cd M4 (you)`. */
export const hitPlace = (h: SearchHit): string => `${h.session.slice(0, 8)} ${h.label}`;
