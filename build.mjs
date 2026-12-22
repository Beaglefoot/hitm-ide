// Builds the extension host bundle (CommonJS, Node) and the webview bundle (browser).
import * as esbuild from "esbuild";
import { chmod, copyFile, cp, mkdir, rm } from "node:fs/promises";
import { writeNotices } from "./release/notices.mjs";

const watch = process.argv.includes("--watch");

const host = {
  entryPoints: ["src/extension.ts"],
  outfile: "dist/extension.cjs",
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node20",
  sourcemap: true,
  // vscode is provided at run time; the SDK finds its Claude Code binary
  // relative to its own package, so it stays in node_modules.
  external: ["vscode", "@anthropic-ai/claude-agent-sdk"],
};

// The terms language server runs in its own Node process, so another editor can run it too.
const termsServer = {
  ...host,
  entryPoints: ["src/termsServer.ts"],
  outfile: "dist/termsServer.cjs",
  external: [],
};

const page = {
  entryPoints: { graph: "webview/graph.ts", sidebar: "webview/sidebar.ts", outline: "webview/outline.ts" },
  outdir: "dist",
  bundle: true,
  platform: "browser",
  format: "iife",
  target: "es2022",
  sourcemap: true,
  minify: !watch,
};

// The conversation panel's script is a module split into chunks, so a code fence's grammar
// loads only when a fence first needs it.
const conversation = {
  ...page,
  entryPoints: { webview: "webview/main.ts" },
  format: "esm",
  splitting: true,
  chunkNames: "chunks/[name]-[hash]",
};

// Chunks are named by their hash, so old ones would pile up.
await rm("dist/chunks", { recursive: true, force: true });
await mkdir("dist", { recursive: true });
// ADR 20261216-143749: `terms` ships with the extension, and `dec` with it.
// ADR 20261221-091348: `places` ships bundled with them. dist/bin holds the tools alone,
// as the extension puts it on PATH, each with its modules beside it; `places` finds its
// Pygments wheel in vendor/, and the providers beside it.
await rm("dist/bin", { recursive: true, force: true });
await mkdir("dist/bin", { recursive: true });
const modules = {
  places: ["places_core.py", "places_provider_references.py"],
  terms: ["terms_core.py", "places_provider_terms.py"],
  dec: ["dec_core.py"],
};
for (const [tool, files] of Object.entries(modules)) {
  await cp(`tools/${tool}/scripts/${tool}`, `dist/bin/${tool}`);
  await chmod(`dist/bin/${tool}`, 0o755);
  for (const file of files) await cp(`tools/${tool}/scripts/${file}`, `dist/bin/${file}`);
}
await cp("tools/places/scripts/vendor", "dist/bin/vendor", { recursive: true });
// ADR 20261221-162050: the hitm plugin, tools/ as it is but for tests, caches and
// packaging; the panel loads it into its sessions, so it reaches no other session.
const notShipped = /(^|\/)(test_[^/]*\.py|references_cases\.json|__pycache__|\.ruff_cache|\.pytest_cache|build|[^/]*\.egg-info|pyproject\.toml|ruff\.toml|README\.md)$/;
await rm("dist/plugin", { recursive: true, force: true });
await cp("tools", "dist/plugin", { recursive: true, filter: (from) => !notShipped.test(from) });
await copyFile("webview/style.css", "dist/webview.css");
await copyFile("webview/graph.css", "dist/graph.css");
await copyFile("webview/sidebar.css", "dist/sidebar.css");
if (watch) {
  for (const options of [host, termsServer, page, conversation]) await (await esbuild.context(options)).watch();
  console.log("watching");
} else {
  const results = await Promise.all([host, termsServer, page, conversation].map((options) => esbuild.build({ ...options, metafile: true })));
  // The licenses of what the bundles took code from, and of what ships beside them.
  writeNotices(results.map((result) => result.metafile), "dist/THIRD-PARTY-NOTICES.md");
  console.log("built dist/");
}
