// A reply shows a finished paragraph at a time: text on screen never changes, so
// the eye keeps its place and references resolve before they show. The SDK
// streams text deltas; this keeps each text block's text so far, says how much of
// it is finished, and hands the block's id to its complete message when it comes.

import type { SDKPartialAssistantMessage } from "@anthropic-ai/claude-agent-sdk";
import { randomUUID } from "node:crypto";

const FENCE_OPEN = /^\s*(`{3,}|~{3,})/;
const FENCE_CLOSE = /^\s*(`{3,}|~{3,})\s*$/;
const LIST_ITEM = /^\s*([-*+]|\d{1,9}[.)])(\s|$)/;
const INDENTED = /^( {2,}|\t)/;
const NOT_IN_LIST = /^[^\s\d*+-]/;

/**
 * The finished part of a reply that is still being written: whole paragraphs,
 * each ended by a blank line. A code fence waits for its closing fence, and a list
 * for the first line after a blank line that is neither an item nor indented, since
 * until then more items may come. A table ends at its blank line like a paragraph.
 */
export function finishedText(text: string): string {
  let cut = 0;
  let fence: string | undefined;
  let list = false;
  /** Where the blank lines inside a list began, when the list may have ended there. */
  let blankAt = -1;
  let pos = 0;
  for (let nl = text.indexOf("\n"); nl >= 0; nl = text.indexOf("\n", pos)) {
    const start = pos;
    const line = text.slice(start, nl);
    pos = nl + 1;
    if (fence) {
      const close = FENCE_CLOSE.exec(line);
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = undefined;
      continue;
    }
    if (!line.trim()) {
      if (!list) cut = start;
      else if (blankAt < 0) blankAt = start;
      continue;
    }
    if (list && blankAt >= 0) {
      if (!LIST_ITEM.test(line) && !INDENTED.test(line)) {
        cut = blankAt;
        list = false;
      }
      blankAt = -1;
    }
    const open = FENCE_OPEN.exec(line);
    if (open) fence = open[1];
    else if (LIST_ITEM.test(line)) list = true;
  }
  // The line being written already ends the list once its first character cannot
  // start an item or an indent, so the list need not wait for that line's end.
  if (!fence && list && blankAt >= 0 && NOT_IN_LIST.test(text.slice(pos))) cut = blankAt;
  return text.slice(0, cut).trimEnd();
}

/** A text block of the reply: its entry id, the text so far, and how much has shown. */
interface Block {
  id: string;
  text: string;
  shown: string;
}

/** The text blocks of the main conversation's replies as they stream in. */
export class ReplyStream {
  /** Blocks of the API message being written, by their index in it. */
  private writing = new Map<number, Block>();
  /** Blocks whose writing ended, waiting for their complete message. */
  private written: Block[] = [];

  /**
   * Applies one stream event. Returns the entry to show when a text block has
   * more finished text than it showed: the same id each time, the text so far.
   */
  event(m: SDKPartialAssistantMessage): { id: string; text: string } | undefined {
    const e = m.event;
    switch (e.type) {
      case "message_start":
        this.written.push(...this.writing.values());
        this.writing.clear();
        return undefined;
      case "content_block_start":
        if (e.content_block.type === "text") this.writing.set(e.index, { id: randomUUID(), text: "", shown: "" });
        return undefined;
      case "content_block_delta": {
        const b = this.writing.get(e.index);
        if (!b || e.delta.type !== "text_delta") return undefined;
        b.text += e.delta.text;
        const done = finishedText(b.text);
        if (done.length <= b.shown.length) return undefined;
        b.shown = done;
        return { id: b.id, text: done };
      }
      case "content_block_stop": {
        const b = this.writing.get(e.index);
        if (b) {
          this.writing.delete(e.index);
          this.written.push(b);
        }
        return undefined;
      }
      default:
        return undefined;
    }
  }

  /**
   * The entry id for a text block of a complete message: the id its paragraphs
   * showed under, so the full text replaces them, or a new one if none showed.
   */
  idFor(text: string): string {
    const blocks = [...this.written, ...this.writing.values()];
    const b = blocks.find((x) => x.text === text) ?? blocks.find((x) => x.shown && text.startsWith(x.shown));
    if (!b) return randomUUID();
    this.written = this.written.filter((x) => x !== b);
    for (const [i, x] of this.writing) if (x === b) this.writing.delete(i);
    return b.id;
  }

  /** The turn ended or was stopped: what showed stays as it is. */
  reset(): void {
    this.writing.clear();
    this.written = [];
  }
}
