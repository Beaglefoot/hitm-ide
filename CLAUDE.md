# HITM

A VS Code extension that eases the load on the person working with Claude: terms,
decisions, tickets, messages and files become symbols with hover cards and links.

## Where things are

- [PLAN.md](PLAN.md): what is built and what is next, as checkboxes by topic.
- [DESIGN.md](DESIGN.md): how each part should work, citing the ADRs it builds on.
  Read the section for a feature before building it, and the ADRs it cites. Build on
  **Decided**; ask the user about anything under **Open** or not covered.
- [docs/decisions/](docs/decisions/INDEX.md): the ADRs, one decision each, with the
  reasons. The index below lists them.
- [README.md](README.md): what the extension does, for its users.
- [DEVELOPMENT.md](DEVELOPMENT.md): how to run it, how the code fits together, the checks, and
  how a release is made.
- `tools/`: the command-line tools HITM is built on, one folder each with its own
  README ([tools/places](tools/places/README.md), [tools/terms](tools/terms/README.md),
  [tools/dec](tools/dec/README.md)); `tools/` is also the one `hitm` plugin, which only
  the panel's sessions load.

## Keeping them current

- Settle decisions with the user in the session's ledger (`dec`) as usual. Ledgers
  are per session, so a new session cannot read an earlier one's `dec N`: when a
  decision that shapes the product is decided, propose promoting it. Once the user
  promotes it (`dec promote N`), cite the new ADR in the DESIGN.md section it shapes,
  with an `ADR id: title` line under **Decided**. Settled details of how a feature
  works go into its ADR too, never into DESIGN.md as text: a new ADR for a new
  choice, a replacing one (`--replaces`) for a change. A section's paragraph changes
  only when the shape of its part does.
- When a feature is done, check it off in PLAN.md and update DESIGN.md if what was
  built differs from what it says. Where it differs from an ADR, that is a new
  decision: settle it with the user and promote it with `--replaces`. Add new work to PLAN.md under its topic, with the next free P number and
  `(needs: …)` naming the items it cannot start without.
- Change all three, and any ADR promoted for the work, in the same commit as the
  code they describe.

## Decisions

@docs/decisions/INDEX.md

## Checks

`npm run typecheck`, `npm test` and `npm run build` must pass. To try a change, the
user runs the dev window with F5 (see DEVELOPMENT.md).
