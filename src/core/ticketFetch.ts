// Reading a ticket from the user's issue tracker. A fetch is a small Agent SDK query
// on the summary model with no built-in tools but ToolSearch, so it finds the
// tracker's MCP tools from the user's settings without loading every tool's schema;
// only tools that read are allowed, and the user's hooks are off. A result Claude
// already got in the conversation is read the same way, with no tools at all.
// Both answer in one JSON shape, whatever the tracker. Free of VS Code.

import type { CanUseTool, Options } from "@anthropic-ai/claude-agent-sdk";
import { loadSdk } from "./session.ts";
import { MAX_CHILDREN, type ChildrenFacts, type TicketFacts } from "./tickets.ts";

const LINK = {
  type: "object",
  required: ["kind", "key"],
  properties: {
    kind: { type: "string", description: "The link as seen from the ticket read: blocks, relates to, parent, subtask…" },
    inverse: { type: "string", description: "The same link as seen from the other ticket: is blocked by, relates to, child, parent…" },
    key: { type: "string" },
    title: { type: "string" },
    status: { type: "string" },
    issueType: { type: "string", description: "The other ticket's type: Bug, Task, Epic…" },
  },
};

export const FACTS_SCHEMA = {
  type: "object",
  required: ["found"],
  properties: {
    found: { type: "boolean" },
    title: { type: "string" },
    status: { type: "string" },
    type: { type: "string", description: "Bug, Task, Story, Epic…" },
    url: { type: "string" },
    gist: { type: "string", description: "One or two plain sentences on what the ticket is about and where it stands." },
    links: { type: "array", items: LINK },
  },
};

const REPORT = `Report it in the required JSON:
- links: every issue link (kind as seen from this ticket, inverse as seen from the
  other), the parent (kind "parent", inverse "child") and subtasks (kind "subtask",
  inverse "parent"), each with the title, status and type the tracker gives for it.
- gist: one or two plain sentences on what the ticket is about and where it stands.
  Say only what the tracker says; do not remark on what it left out.
- found: false only when the tracker says there is no such ticket.`;

export interface FetchOptions {
  cwd: string;
  model?: string;
  /** The ticket's link from hitm.ticketUrl, which names the tracker's site. */
  url?: string;
}

export interface FetchResult {
  facts: TicketFacts;
  /** Tokens the query read and wrote, for the next cost hint. */
  tokens: number;
}

/** Tools named like reads, and none named like writes. */
export function readsOnly(name: string): boolean {
  if (!name.startsWith("mcp__")) return false;
  const tool = name.split("__").slice(2).join("__");
  return /get|search|view|list|fetch|read|lookup|query|find/i.test(tool) && !/create|edit|update|delete|transition|add|write|remove|move|assign|comment|post|set/i.test(tool);
}

const onlyReads: CanUseTool = async (name, input) =>
  readsOnly(name) ? { behavior: "allow", updatedInput: input } : { behavior: "deny", message: "Ticket lookups only read." };

type Block = { type?: string; id?: string; name?: string; tool_use_id?: string; is_error?: boolean };

/**
 * How many of a lookup's MCP tool calls came back without an error. None means the
 * tracker was never reached: its server did not connect, or no tool was found, so a
 * "not found" from the model says nothing about the ticket.
 */
export function trackerAnswers(messages: Array<{ type: string; message?: { content?: unknown } }>): number {
  const calls = new Set<string>();
  let answered = 0;
  for (const m of messages) {
    const content = m.message?.content;
    if (!Array.isArray(content)) continue;
    for (const b of content as Block[]) {
      if (m.type === "assistant" && b.type === "tool_use" && b.id && b.name?.startsWith("mcp__")) calls.add(b.id);
      if (m.type === "user" && b.type === "tool_result" && b.tool_use_id && calls.has(b.tool_use_id) && !b.is_error) answered++;
    }
  }
  return answered;
}

const UNREACHED =
  "the tracker's tools could not be reached (is its MCP server connected? /mcp in Claude Code shows it)";

async function ask(
  prompt: string,
  options: Options,
  schema: Record<string, unknown>,
): Promise<{ output: unknown; tokens: number; answers: number }> {
  const { query } = await loadSdk();
  const q = query({ prompt, options: { ...options, persistSession: false, outputFormat: { type: "json_schema", schema } } });
  const seen: Array<{ type: string; message?: { content?: unknown } }> = [];
  for await (const m of q) {
    if (m.type === "assistant" || m.type === "user") seen.push(m as (typeof seen)[number]);
    if (m.type !== "result") continue;
    if (m.subtype !== "success") throw new Error(m.subtype);
    const u = m.usage as unknown as Record<string, number | undefined>;
    const tokens = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.output_tokens ?? 0);
    return { output: m.structured_output, tokens, answers: trackerAnswers(seen) };
  }
  throw new Error("the lookup ended without an answer");
}

/** The tracker's tools, found while its server may still be connecting. */
const FIND_TOOLS =
  "Find the tracker's tools with ToolSearch; if it says a server is still connecting, search again.";

/** `searched`: the lookup had to reach the tracker itself, so a not-found without its answer is a failure. */
async function run(prompt: string, options: Options, searched: boolean): Promise<FetchResult> {
  const { output, tokens, answers } = await ask(prompt, options, FACTS_SCHEMA);
  const facts = output as TicketFacts | undefined;
  if (!facts || typeof facts.found !== "boolean") throw new Error("the lookup gave no answer");
  if (searched && !facts.found && !answers) throw new Error(UNREACHED);
  return { facts, tokens };
}

const GIST_SCHEMA = {
  type: "object",
  required: ["gist"],
  properties: { gist: { type: "string", description: "One or two plain sentences on what the issue is about and where it stands." } },
};

/**
 * A gist for a GitHub or GitLab issue that `gh` or `glab` read: the summary model,
 * with no tools, on the title, status and body. The read itself costs no tokens.
 */
export async function writeGist(key: string, facts: TicketFacts, body: string, o: FetchOptions): Promise<{ gist: string; tokens: number }> {
  const text = body.length > 12_000 ? body.slice(0, 12_000) + "\n…(cut)" : body;
  const { output, tokens } = await ask(
    `${facts.type ?? "Issue"} ${key}: ${facts.title ?? ""}\nStatus: ${facts.status ?? ""}\n\n${text.trim() || "(no description)"}`,
    {
      cwd: o.cwd,
      ...(o.model ? { model: o.model } : {}),
      systemPrompt:
        "You read one issue or merge request and say in one or two plain sentences what it is about and where it stands. " +
        "Say only what it says; do not remark on what it left out.",
      tools: [],
      settingSources: [],
      maxTurns: 2,
    },
    GIST_SCHEMA,
  );
  const gist = (output as { gist?: unknown } | undefined)?.gist;
  if (typeof gist !== "string" || !gist.trim()) throw new Error("the summary gave no gist");
  return { gist, tokens };
}

/** Looks a ticket up in the tracker, with its links. */
export function fetchTicket(key: string, o: FetchOptions): Promise<FetchResult> {
  const site = o.url ? `The ticket's page is ${o.url}, which names the tracker's site.\n` : "";
  return run(`Look up ticket ${key}, with its links, parent and subtasks.`, {
    cwd: o.cwd,
    ...(o.model ? { model: o.model } : {}),
    systemPrompt:
      `You look up one ticket in the user's issue tracker. ${FIND_TOOLS} ` +
      `Then read the ticket. Only read: never create, edit, comment or transition.\n${site}\n${REPORT}`,
    tools: ["ToolSearch"],
    // The user's settings give the tracker's MCP servers; their hooks would run in here too.
    settings: { disableAllHooks: true },
    permissionMode: "default",
    canUseTool: onlyReads,
    maxTurns: 8,
  }, true);
}

/** Reads what a tracker tool returned in the conversation, so no second lookup is needed. */
export function readToolResult(key: string, tool: string, result: string, o: FetchOptions): Promise<FetchResult> {
  const text = result.length > 40_000 ? result.slice(0, 40_000) + "\n…(cut)" : result;
  return run(`Here is what the issue tracker tool ${tool} returned for ticket ${key}:\n\n${text}`, {
    cwd: o.cwd,
    ...(o.model ? { model: o.model } : {}),
    systemPrompt: `You read what an issue tracker returned for one ticket. Use only what it says.\n\n${REPORT}`,
    tools: [],
    settingSources: [],
    maxTurns: 2,
  }, false);
}

const CHILDREN_SCHEMA = {
  type: "object",
  required: ["found", "children"],
  properties: {
    found: { type: "boolean", description: "false only when the tracker says there is no such epic." },
    children: {
      type: "array",
      items: {
        type: "object",
        required: ["key"],
        properties: {
          key: { type: "string" },
          title: { type: "string" },
          status: { type: "string" },
          issueType: { type: "string", description: "Bug, Task, Story…" },
        },
      },
    },
    total: { type: "number", description: "How many children the search says there are in all, when it says." },
  },
};

export interface ChildrenResult {
  found: boolean;
  facts: ChildrenFacts;
  tokens: number;
}

/** Lists an epic's children in the tracker: a search, since the epic's own read leaves them out. */
export async function listChildren(key: string, o: FetchOptions): Promise<ChildrenResult> {
  const site = o.url ? `The epic's page is ${o.url}, which names the tracker's site.\n` : "";
  const { output, tokens, answers } = await ask(
    `List the child issues of epic ${key}.`,
    {
      cwd: o.cwd,
      ...(o.model ? { model: o.model } : {}),
      systemPrompt:
        `You list the child issues of one epic in the user's issue tracker. ${FIND_TOOLS} ` +
        `Then search for the issues whose parent is the epic (in Jira, JQL \`parent = KEY\`; on an older Jira, ` +
        `\`"Epic Link" = KEY\`), at most ${MAX_CHILDREN}, asking only for key, summary, status and issue type. ` +
        `Only read: never create, edit, comment or transition.\n${site}\n` +
        `Report each child's key, title, status and type as the tracker gives them, and the search's total when it gives one. ` +
        `found: false only when the tracker says there is no such epic.`,
      tools: ["ToolSearch"],
      settings: { disableAllHooks: true },
      permissionMode: "default",
      canUseTool: onlyReads,
      maxTurns: 8,
    },
    CHILDREN_SCHEMA,
  );
  const out = output as { found?: unknown; children?: unknown; total?: unknown } | undefined;
  if (!out || typeof out.found !== "boolean" || !Array.isArray(out.children)) throw new Error("the lookup gave no answer");
  // Without one answer from the tracker, neither "no such epic" nor "no children" is known.
  if (!answers) throw new Error(UNREACHED);
  return {
    found: out.found,
    facts: { children: out.children as ChildrenFacts["children"], ...(typeof out.total === "number" ? { total: out.total } : {}) },
    tokens,
  };
}
