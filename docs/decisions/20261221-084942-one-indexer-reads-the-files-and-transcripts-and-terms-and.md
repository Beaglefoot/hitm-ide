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

## Amended 2026-12-21

origin: session 4f3aa9cb-7025-495e-a4fd-78d55d2332f3 message a20b0741-b3f1-42f7-8c1f-00e0bc38ec9f

The references provider reads a message in a conversation by the panel's rules and a
file by the documents' rules. They differ in one form: a bare `#12`, an issue of the
origin repository, counts in a message, as the panel links it there, and not in a
file. The session's own references (`D3`, `M7`, `S2`, `[[T1]]`) are recorded in
neither, since Find references is for ADRs, tickets and issues, and document items.

## Why
A bare `#12` is left out of documents because only the host could confirm it is an
issue, and a document is read by people without the session. In a conversation the
panel already draws it as an issue, so a place that the panel links and Find
references omits would read as a gap. A session's own numbers mean nothing outside
that session's ledger.
