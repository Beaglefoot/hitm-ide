// Builds the extension host bundle (CommonJS, Node) and the webview bundle (browser).
import * as esbuild from "esbuild";
import { copyFile, mkdir, rm } from "node:fs/promises";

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
await copyFile("webview/style.css", "dist/webview.css");
await copyFile("webview/graph.css", "dist/graph.css");
await copyFile("webview/sidebar.css", "dist/sidebar.css");
if (watch) {
  for (const options of [host, termsServer, page, conversation]) await (await esbuild.context(options)).watch();
  console.log("watching");
} else {
  await Promise.all([esbuild.build(host), esbuild.build(termsServer), esbuild.build(page), esbuild.build(conversation)]);
  console.log("built dist/");
}
