---
id: 20261208-160126
status: active
date: 2026-11-18
topic: tickets
---
# Tickets are fetched by a small background query that finds the tracker's tools with ToolSearch

Records are filled two ways. When Claude calls a tracker's MCP tool with exactly one
key, the panel keeps the result, read into the record's shape by the summary model
with no tools. A key never fetched is fetched in the background by a small Agent SDK
query on the summary model: ToolSearch only, so the tracker's tools are found without
loading every MCP schema; only tools named like reads are allowed; the user's hooks
are off. Automatic fetches happen only for keys whose prefix is listed in
`hitm.ticketPrefixes`; any other key has **Fetch** in its card. History read back
when the panel opens records citations but fetches nothing.

## Why
Loading every MCP schema costs 130k+ tokens a query; finding the tracker's tools with
ToolSearch costs about 40k, mostly cached. Read-only tools and no hooks keep a
background fetch from changing anything.
