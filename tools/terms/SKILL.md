---
name: terms
description: >-
  USE WHEN the user types /terms or /terms:terms. This project's term list via the
  `terms` shell tool: lists open entries and settled terms with how often each word
  was seen, shows one with every sighting (`/terms 3`), settles one (`/terms 3 feature
  view`), walks the open ones with `/terms n`, checks files for retired words
  (`/terms check PATH`), lists where an entry's words appear in the project's
  Markdown, code comments and conversations (`/terms where TERM`), and with `/terms scan PATH...` or `/terms sync` files entries
  for ideas described with more than one word in documents or the conversation;
  `/terms glossary analyze [PATH]` learns how the team's glossary is written and
  `/terms glossary sync` keeps it in step with the list. User-invoked only.
disable-model-invocation: true
argument-hint: "[N [term] | n [term] | scan PATH... | sync | check PATH... | where TERM | index | glossary analyze [PATH] | glossary sync | show TERM | unalias N -w WORD | rm N [@ PATH:LINE]]"
---

# terms — one name for each idea

The `terms` command below already ran with the user's arguments (`$ARGUMENTS`; no
arguments lists the entries):

```!
"$HOME/.local/bin/terms" --stdin 2>&1 <<'TERMS_ARGS'
$ARGUMENTS
TERMS_ARGS
```

## If the arguments were `scan PATH...` or `sync`

The output above lists the entries already on file. Then, running `terms` through Bash:

1. `scan`: read each PATH (a directory means the documents in it) and run
   `terms check PATH...`, which records every retired word it finds. `sync`: go
   through this conversation instead, the user's messages and documents quoted in it.
2. Find ideas described with two or more different words, in any language, that no
   entry covers. Skip a word that is already a word of an entry, dismissed ones
   included: `terms seen <word> @ <file:line>` records the sighting instead, and
   `terms alias <N> -w <word> @ <file:line>` adds a new word for a known idea.
3. For each idea, `terms propose <the idea, one sentence> -w <word> @ <file:line>...
   -w <word> @ <file:line>... -r <recommended term>`. Give every place a word was
   seen (`@ conversation` or no `@` for the chat). Recommend the word the code uses,
   else the one used most; English.
4. Say how many entries you filed and how many sightings you recorded, then run
   `terms` and show the table in a ```text fence. Do not edit the documents.

## If the arguments were `glossary analyze [PATH]`

If the output above says the glossary already fits, takes the default form, or is
missing, relay it as one line and stop. If it says the session writes the settings:

1. Read the glossary file it names, all of it.
2. Write settings for it as the output describes, and check them through Bash:
   `terms glossary analyze PATH --settings - <<'EOF'` with the JSON object, then
   `EOF`. If the file is not a glossary, say why and stop.
3. When it lists lines that do not fit, revise the settings and check again, up to
   five tries; then show the last result and stop.
4. When they fit, show its output (the settings and the entries they read) in a
   ```text fence and ask the user whether to save them. Only on a yes, run the same
   command with `--yes` added, then say `terms glossary sync` is next, naming
   `CLAUDE.md` or `AGENTS.md` if it says it changed them: they go in the same commit
   as the glossary.

## Otherwise

Relay the output verbatim: a listing or an entry in a ```text fence, a one-line
result as one line. Do not call any tool.

One exception: if it says `.local/bin/terms` was not found ("No such file or
directory" or "command not found"), the `~/.local/bin/terms` link is missing: the
`terms` plugin is not installed, or the manual link was never made (see the plugin's
README.md, beside this file).
