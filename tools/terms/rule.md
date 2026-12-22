# terms: one name for each idea

The `terms` tool keeps this project's term list (`terms -h` for usage; the user works
it with `/terms` and sees the open count in the status line). Each entry is an idea
described with more than one word, numbered T1, T2, ...; settling one picks its term
and retires the other words. Terms are English; words for the same idea in another
language are its variants.

- In replies and in files you write, use the settled terms below. A retired word is
  fine only when you mention it as a word (inline code) or quote someone (a `>`
  quote). A Stop hook checks each reply and asks you to restate the sentences that
  used one.
- When you notice two or more words for one idea, in the conversation or in a
  document you read, and no entry covers it, file one before the reply:
  `terms propose <the idea, one sentence> -w <word> @ <file:line> -w <word> -r <term you recommend>`
  (a word without `@` was seen in the conversation). Cite it as `T<N>` in the reply
  and use the recommended word until the user settles it.
- To find where an idea's words appear in the project's Markdown, code comments and
  conversations, run `terms where <N|term|word>` instead of grepping: it answers from
  an index of the project's files and of the transcripts Claude Code keeps for it, kept
  up to date as they change.
- To find where something was said in this project's conversations, the user's
  messages or your replies, run `places search <text>` instead of grepping the
  transcripts: it lists each message that holds the text, in any case, the session
  changed last first, as `cdf890cd M4 (you): <the line>`. Cite one as "M4 in
  cdf890cd".
- Record what the index cannot see: `terms seen <word>` for a word that came up in
  the conversation, `terms check <file>` for a document outside the project. `terms
  alias <N> -w <word> @ <file:line>` adds a new word for a known idea.
- When the user settles an entry in chat, record it: `terms <N> <term>`. If it warns
  that it retires single words, tell the user and suggest a narrower phrase for each;
  on a yes, `terms alias <N> -w <phrase>`, and only once that succeeds,
  `terms unalias <N> -w <word>`.
- When the user says a word at a place in a file means something else there, record
  it: `terms rm <N> @ <file:line>` (it is shared with the team). Do not mark places on
  your own to quiet the check.
- Do not edit other people's documents to apply the terms unless the user asks.
- Quote arguments that contain apostrophes or other shell characters. If `terms` is
  missing, say so once and carry on; the list is bookkeeping, not the task.
