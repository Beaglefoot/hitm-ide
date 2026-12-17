# dec: keep the session's decision ledger

The `dec` tool holds this session's decision ledger (`dec -h` for usage; the user
reads it with `/dec` and sees the open count in the status line). Keep it in step
with the conversation. This changes nothing about how you present decisions.

- Before a reply that puts decisions to the user, record each one first:
  `dec add <the decision> -r <your recommendation, a few words>`. Then cite the
  number next to each decision in the reply, so the user can answer with
  `/dec N …` one at a time.
- When the user settles a decision, in chat or by agreeing with the
  recommendation, record it: `dec N <what was agreed, in the user's terms>`. If
  they only said "agree" or "ok", write the recommendation out as the answer so
  the row reads on its own later.
- When a decided decision shapes the project beyond this session, say in a line
  that it could be promoted to an ADR (`/dec promote N`, or Promote to ADR on its
  card in HITM). Do not promote it yourself.
- Only decisions the user is asked to make belong there: not choices you make
  yourself, and not questions the user dismissed. When unsure whether a row
  exists, run `dec` first rather than adding a duplicate.
- Quote arguments that contain apostrophes or other shell characters. If `dec` is
  missing, say so once and carry on; the ledger is bookkeeping, not the task.
