import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSessionLink, sessionLink } from "../src/core/links.ts";

const S = "cdf890cd-73c5-42b0-89f7-9e559953339d";
const M = "3f2a0000-1111-2222-3333-444455556666";

test("a message's link names its session and its uuid, and reads back (ADR 20261216-144053)", () => {
  const link = sessionLink(S, M);
  assert.equal(link, `vscode://local.hitm-ide/session/${S}?message=${M}`);
  const uri = new URL(link);
  assert.deepEqual(parseSessionLink(uri.pathname, uri.search.slice(1)), { session: S, message: M });
});

test("a link to a session alone opens the session; anything else names nothing", () => {
  assert.deepEqual(parseSessionLink(`/session/${S}`, ""), { session: S });
  assert.deepEqual(parseSessionLink(`/session/${S.toUpperCase()}/`, "message=not a uuid"), { session: S });
  assert.equal(parseSessionLink("/session/cdf890cd", ""), undefined);
  assert.equal(parseSessionLink(`/sessions/${S}`, ""), undefined);
});
