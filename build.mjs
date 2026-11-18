// Builds the extension host bundle (CommonJS, Node) and the webview bundle (browser).
import * as esbuild from "esbuild";
import { copyFile, mkdir } from "node:fs/promises";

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

const page = {
  entryPoints: { webview: "webview/main.ts", graph: "webview/graph.ts", sidebar: "webview/sidebar.ts" },
  outdir: "dist",
  bundle: true,
  platform: "browser",
  format: "iife",
  target: "es2022",
  sourcemap: true,
  minify: !watch,
};

await mkdir("dist", { recursive: true });
await copyFile("webview/style.css", "dist/webview.css");
await copyFile("webview/graph.css", "dist/graph.css");
await copyFile("webview/sidebar.css", "dist/sidebar.css");
if (watch) {
  for (const options of [host, page]) await (await esbuild.context(options)).watch();
  console.log("watching");
} else {
  await Promise.all([esbuild.build(host), esbuild.build(page)]);
  console.log("built dist/");
}
