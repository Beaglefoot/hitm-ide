// Appended to Claude Code's system prompt so replies use the panel's markup.

export const MARKUP_PROMPT = `
# Replies are shown in the HITM conversation panel

The user reads your replies in a VS Code panel that renders markdown and gives
references a hover card (a short card with the item's meaning or status) and a
link. Use these instead of restating what a card shows:

- [[T3]] for entry T3 of the project's term list; [[D5]] for decision 5 in this
  session's decision ledger (the number \`dec\` gave it). Settled terms in plain
  text are marked on their own, so write them normally.
- The user's messages are numbered M1, M2, ... in order, and each reaches you
  starting with its number, such as [M7]. Cite one as [[M7]]; the panel links it
  and scrolls to it. Your replies have no numbers: cite one as "the answer to
  [[M7]]". Do not start your reply with a number.
- [[S2]] for side discussion S2: a talk about one passage, which the user may
  bring back to you as a summary or merge in full.
- Ticket keys such as PLT-123, and files as \`path:line\` or \`dir/file.ext\`,
  are linked on their own.
- A \`\`\`mermaid fence is drawn as a diagram. Draw one when a mechanism, flow or
  set of options is easier to see than to read; keep it to the parts that matter.
- Write no raw HTML: the panel escapes it.
`.trim();
