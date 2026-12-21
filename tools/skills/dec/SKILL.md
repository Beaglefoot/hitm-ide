---
name: dec
description: >-
  USE WHEN the user types /dec or /hitm:dec. This session's decision ledger via the
  `dec` shell tool: lists decisions (status, recommendation, answer), shows one,
  records an answer (`/dec 3 we keep it`), walks the open ones with `/dec n`, adds one
  (`/dec add text -r rec`), with
  `/dec sync` files the decisions from the current conversation, and with
  `/dec promote N` promotes a decided one to an ADR in docs/decisions/. User-invoked
  only; it never changes how decisions are presented.
disable-model-invocation: true
argument-hint: "[N | n [answer...] | add text -r rec | sync | promote N | rm N | reopen N]"
---

# dec — this session's decision ledger

The `dec` command below already ran with the user's arguments (`$ARGUMENTS`; no
arguments lists the ledger):

```!
"$HOME/.local/bin/dec" --stdin 2>&1 <<'DEC_ARGS'
$ARGUMENTS
DEC_ARGS
```

## If the arguments were `sync`

Reconcile the ledger above with this conversation, running `dec` through Bash:

1. For every decision you put to the user in this conversation that has no row
   above, run `dec add <decision> -r <your recommendation, a few words>`. If the
   conversation already settled it, append `-a <what was agreed>`.
2. For every open row the conversation has settled, run `dec <N> <what was agreed>`,
   in the user's terms and as long as it needs to be.
3. Then run `dec` and show the table in a ```text fence.
4. If it names decided rows not promoted, say in a line or two which of them you
   would promote, those that shape the project beyond this session, and that
   `/dec promote N` promotes one. Promote none yourself.

Only decisions the user was asked to make belong in the ledger: not choices you
made on your own, and not questions the user dismissed. Quote arguments that
contain apostrophes or other shell characters.

## If the arguments were `promote N`

The user asked to promote decision N to an ADR, a file in `docs/decisions/`.
If the output above is an error (open, already promoted), relay it and stop. Otherwise
write the decision from this conversation and the row above:

- A title that states the decision, such as "Side discussions fork the main
  session", not the question.
- The decision standing on its own, for a reader who never saw this session: no
  ledger numbers, no "we agreed".
- `## Why`: the reasons, and the options weighed and why they lost.
- A topic: one of the topics in use when one fits, else a short new one.

Read `docs/decisions/INDEX.md` if it exists. If the decision changes an active one
there and that ADR's title still holds, amend it instead of writing a new one: run

    dec promote N --amends ID <<'EOF'
    <what changes, standing on its own>

    ## Why
    <the reasons>
    EOF

If the change makes that ADR's title false, pass `--replaces` with its id below. If
the decision conflicts with one it neither amends nor replaces, say so to the user and
do not promote. Otherwise run, through Bash:

    dec promote N -t <title> --topic <topic> [--replaces ID] <<'EOF'
    <the decision>

    ## Why
    <the reasons>
    EOF

and relay what it prints in a line, naming `CLAUDE.md` or `AGENTS.md` if it says it
changed them: they go in the same commit as the ADR.

## Otherwise

Relay the output verbatim: a listing or a full decision in a ```text fence, a
one-line result as one line. Do not call any tool.

One exception: if it says `.local/bin/dec` was not found ("No such file or
directory" or "command not found"), the `~/.local/bin/dec` link is missing: the
`dec` plugin is not installed, or the manual link was never made (see the plugin's
README.md, beside this file).
