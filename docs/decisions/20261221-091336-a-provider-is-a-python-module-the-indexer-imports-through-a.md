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

## Amended 2026-12-21

origin: session 3f45737e-704c-49fa-9c8c-fde22aa62ec9 #21

A provider judges each file on its own: what depends on the project as a whole or on
a user's settings is applied by whoever reads the index, not by the provider. The
references provider records every word shaped like a ticket key (`ABC-123`) without
judging it; the editor applies its ticket prefixes and the ticket records when it
reads the index, and `places where` is asked about a key by name. So the index is the
same whoever runs it, from the editor or the command line or CI, and the prefixes stay
a VS Code setting.

## Why
A provider that read the prefixes would build a different index for each person's
settings, and CI could not read them at all. Moving the setting into a project file
was weighed: it would make one list for the team, at the cost of a new file to keep.
The words that look like keys and are not, such as `UTF-8`, cost little to keep and
are never shown.

## Amended 2026-12-21

origin: session 3f45737e-704c-49fa-9c8c-fde22aa62ec9 #22

The references provider records every word shaped like a document item (`P13`) in
each file, whether or not a file defines it; whoever reads the index keeps only the
items some project file defines. A provider has no key for the whole project that
the set of defined items would make part of.

## Why
Collecting the defined items first would tie every file's places to every other
file: a new plan item would have the whole project read again for this provider.
Judging at read time keeps each file's places to that file.
