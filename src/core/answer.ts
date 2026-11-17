// Answering a decision from its hover card. The card sends the same `/dec N …` line
// the user could type, so the panel records it, shows it and tells Claude exactly as
// for a typed command. Free of Node and VS Code: the page imports it.

/** The `/dec` line that records an answer, on one line; undefined when there is none. */
export function answerCommand(id: number, answer: string): string | undefined {
  const text = answer.replace(/\s+/g, " ").trim();
  return text ? `/dec ${id} ${text}` : undefined;
}
