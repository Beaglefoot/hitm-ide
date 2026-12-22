// ADR 20261216-144053: a message's address outside the panel, a `vscode://` link
// any app can open: vscode://beaglefoot.hitm-ide/session/<id>?message=<uuid>.

/** The extension's id, publisher and name from package.json: the link's host. */
export const EXTENSION_ID = "beaglefoot.hitm-ide";

const SESSION = /^\/session\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;
/** A transcript message's uuid, or an entry id of the panel's own, which is one too. */
const MESSAGE = /^[0-9a-f-]{36}(:\d+)?$/i;

/** The link to a message of a session; without one, to the session. */
export function sessionLink(sessionId: string, messageId?: string): string {
  return `vscode://${EXTENSION_ID}/session/${sessionId}${messageId ? `?message=${messageId}` : ""}`;
}

/** The session and message a link's path and query name, or undefined when they name none. */
export function parseSessionLink(path: string, query: string): { session: string; message?: string } | undefined {
  const session = path.match(SESSION)?.[1]?.toLowerCase();
  if (!session) return undefined;
  const message = new URLSearchParams(query).get("message") ?? undefined;
  return message && MESSAGE.test(message) ? { session, message } : { session };
}
