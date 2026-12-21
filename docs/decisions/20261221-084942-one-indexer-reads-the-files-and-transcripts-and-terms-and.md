---
id: 20261221-084942
status: active
date: 2026-12-21
topic: index
origin: session 3f45737e #1
---
# One indexer reads the files and transcripts, and terms and references are its providers

One indexer reads the project's files and the transcripts Claude Code still keeps, in
one pass, and keeps one cache. It decides what is read: the files git lists, the
comments of code files, what each transcript added since the last run. Providers
decide what counts as a place in what it reads, each with its own rules and its own
part of the cache:

- **terms**: the words of the term list's entries, as the term index finds them today.
- **references**: where decisions (`ADR id`, `[[adr:id]]`), tickets and issues, and
  document items are cited, by the rules the panel and the terms server read them with.

Find references for a term, a decision or a ticket lists the places its provider
recorded, in files and in conversations. What an item is (its text, whether it is
done, what it needs) stays with the editor's Markdown reader; the references provider
records only where it is cited. A change to one provider's rules or inputs (the term
list, the ticket prefixes) rebuilds that provider's part only.

## Why
Find references for decisions and tickets needs their places in files and
conversations, and nothing recorded them: the term index holds term words only.
Putting references into the term index would make it about something other than
terms, which is why document references were kept apart from it. A second index of
its own for references would read every file and transcript again and keep a second
cache. One indexer with providers keeps a single pass and a single cache, while each
kind keeps its own rules: the indexer knows nothing of terms or tickets, and a
provider nothing of files or transcripts.
