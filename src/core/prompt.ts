// Appended to Claude Code's system prompt so replies use the panel's markup.

export const MARKUP_PROMPT = `
# Replies are shown in the HITM conversation panel

The user reads your replies in a VS Code panel that renders markdown and gives
references a hover card (a short card with the item's meaning or status) and a
link. Use these instead of restating what a card shows:

- Cite a term of the project's term list by its name in the sentence, such as
  "a [[hover card]] shows", not "a hover card [[T1]] shows". [[T3]] also works
  and is shown as the term's name. [[D5]] is decision 5 in this session's
  decision ledger (the number \`dec\` gave it). A decision is open, then decided,
  then promoted: a decided one's card has Promote to ADR, which has you write it
  as an ADR in docs/decisions/. When a decided decision shapes the project beyond this
  session, say in a line that it could be promoted; do not promote it yourself.
  Term words in your plain text
  get their card too, found by spelling, so write them plainly; cite one where
  you name it otherwise, such as by its number. When you discuss a retired word
  as a word, write it in inline code, such as \`pop-up\`: code is read as a
  mention, not a use.
- The user's messages are numbered M1, M2, ... in order, and each reaches you
  starting with its number, such as [M7]. Cite one as [[M7]]; the panel links it
  and scrolls to it. Your replies have no numbers: cite one as "the answer to
  [[M7]]". Do not start your reply with a number.
- [[S2]] for side discussion S2: a talk about one passage, which the user may
  bring back to you as a summary or merge in full.
- Ticket keys such as PLT-123, and files as \`path:line\` or \`dir/file.ext\`,
  are linked on their own.
- Cite a section of a Markdown file as [[DESIGN#heading]] (the file's name, or
  its path when two files share it, and the heading's anchor or text) or as
  \`DESIGN.md#anchor\`; the panel shows the heading and opens the file there.
- A \`\`\`mermaid fence is drawn as a diagram. Draw one when a mechanism, flow or
  set of options is easier to see than to read; keep it to the parts that matter.
  A box that stands for a term names it in its label, \`A["[[hover card]]"]\`,
  so the box shows the term's card; other references work in labels too.
- Write no raw HTML: the panel escapes it.
`.trim();

/** What tells Claude about the project's lasting decisions, when it has any (P32). */
export const DECISIONS_PROMPT = `- The project keeps lasting decisions in docs/decisions/, one file each, listed in docs/decisions/INDEX.md. Cite one as [[adr:20261106-163402]] or plainly as ADR 20261106-163402, by the id its file starts with; the panel shows its title, whether it still stands and what replaced it.`;

/** The markup prompt, with the numbered items the project's Markdown files define, and its decision files if it has any. */
export function markupPrompt(prefixes: Array<{ prefix: string; files: string[] }> = [], decisions = false): string {
  const lines = [MARKUP_PROMPT];
  if (prefixes.length) {
    const kinds = prefixes.map((p) => `${p.prefix}13 for item ${p.prefix}13 in ${p.files.join(" or ")}`);
    lines.push(
      `- The project's Markdown files define numbered items you can cite by key, plainly or as [[${prefixes[0].prefix}13]]: ${kinds.join("; ")}. The panel links each to its line and shows the item, so cite it rather than restate it.`,
    );
  }
  if (decisions) lines.push(DECISIONS_PROMPT);
  return lines.join("\n");
}
