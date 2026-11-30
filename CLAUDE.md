# HITM

A VS Code extension that eases the load on the person working with Claude: terms,
decisions, tickets, messages and files become symbols with hover cards and links.

## Where things are

- [PLAN.md](PLAN.md): what is built and what is next, as checkboxes by topic.
- [DESIGN.md](DESIGN.md): how each part should work and the decisions behind it.
  Read the section for a feature before building it. Build on **Decided**; ask the
  user about anything under **Open** or not covered.
- [README.md](README.md): how to run it, how the code fits together, and the checks.

## Keeping them current

- Settle decisions with the user in the session's ledger (`dec`) as usual. Ledgers
  are per session, so a new session cannot read an earlier one's `dec N`: when a
  decision that shapes the product is settled, write it into the DESIGN.md section,
  stated on its own, without ledger numbers.
- When a feature is done, check it off in PLAN.md and update DESIGN.md if what was
  built differs from what it says. Add new work to PLAN.md under its topic, with the next free P number and
  `(needs: …)` naming the items it cannot start without.
- Change all three in the same commit as the code they describe.

## Checks

`npm run typecheck`, `npm test` and `npm run build` must pass. To try a change, the
user runs the dev window with F5 (see README).
