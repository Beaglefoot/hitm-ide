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

## Amended 2026-12-21

origin: session 4f3aa9cb-7025-495e-a4fd-78d55d2332f3 message a20b0741-b3f1-42f7-8c1f-00e0bc38ec9f

The references provider records a heading reference's file as written, resolved
against the citing file's folder when it is written from there (`./x.md`, `../x.md`):
`[[DESIGN#outline]]` is recorded as `DESIGN#outline`, and `../DESIGN.md#outline` in
`docs/notes.md` as `DESIGN.md#outline`. Whoever reads the index resolves a bare name
against the project's Markdown files, as the panel does: by its path, else by a name
only one file has. So `places where docs/DESIGN.md#outline` does not list a place
written `DESIGN#outline`.

## Why
Which file a bare name means depends on the project's files as a whole (a second
`DESIGN.md` makes the name ambiguous), which a provider judging each file on its own
cannot know. A path written from the citing file is that file's own business, so the
provider resolves it. Resolving every name in the provider was weighed: it would tie
each file's places to every other file, as collecting the defined items would.

## Amended 2026-12-21

origin: session 4f3aa9cb-7025-495e-a4fd-78d55d2332f3 message a20b0741-b3f1-42f7-8c1f-00e0bc38ec9f

The references provider keys a GitHub or GitLab issue without the hosts a user is
logged in to. `owner/repo#12` and a bare `#12` take their host and repository from the
clone's `origin` remote, which is the provider's key for the whole project, so a new
remote reads everything again; on github.com a repository is `owner/repo` and `!12`
is nothing, on any other host groups nest and `!12` is a merge request. A link is an
issue by its shape: one with `/-/` is GitLab's (`/-/issues/3`, `/-/merge_requests/4`,
`groups/…/-/epics/6`), `owner/repo/issues/12` or `/pull/12` GitHub's. Whoever reads
the index keeps an issue only on a host it knows as a forge.

## Why
Which hosts are GitLab comes from the hosts glab is logged in to, a fact about one
person, so a provider that asked it would build a different index for each person, as
a provider reading the ticket prefixes would. The remote belongs to the clone and is
the same whoever runs the index, from the editor, the command line or CI.
