---
id: 20261221-091336
status: active
date: 2026-12-21
topic: index
origin: session 3f45737e #10
---
# A provider is a Python module the indexer imports, through a fixed interface

The indexer imports each provider as a Python module, found by a module name pattern,
so it never names a provider itself. A provider gives:

- its name and version;
- a key for the whole project: the inputs its rules read, such as the term list's
  words; when it changes, the provider's part of the index is rebuilt;
- a key for each file: inputs tied to one file, such as the not-here marks there;
  when it changes, that file is read again for this provider;
- the places in a text, given what the text is: a Markdown file, the comments of a
  code file, or a message in a conversation.

The indexer reads the files and transcripts, finds the comments, keeps the cache and
decides what to read again; the provider only says what counts as a place.

## Why
The indexer stays free of what each kind counts, and each kind keeps its own rules.
Providers as separate processes speaking JSON were weighed: they would allow any
language, but send every file across a pipe, and every provider is written in
Python.
