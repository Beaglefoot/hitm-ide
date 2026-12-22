// Packs the VSIX from a build in dist/: `node release/package.mjs`. One VSIX serves
// every platform: the panel runs the Claude Code installed on the user's machine, so
// the Agent SDK ships without a binary. The SDK is the one package left unbundled;
// the bundles in dist/ hold the rest, and nothing else of node_modules ships.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const out = join(root, "build", "vsix");
const stage = join(out, "stage");
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const vsce = join(root, "node_modules", ".bin", "vsce");

if (!existsSync(join(root, "dist", "extension.cjs"))) throw new Error("no build in dist/: run npm run build first");
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
const copy = (from, to = from, filter) => cpSync(join(root, from), join(stage, to), { recursive: true, filter });
copy("package.json");
// Source maps stay out: they would double the bundles' size for a debugger no user attaches.
copy("dist", "dist", (from) => !from.endsWith(".map"));
copy("media");
copy("README.md");
copy("CHANGELOG.md");
copy("dist/THIRD-PARTY-NOTICES.md", "THIRD-PARTY-NOTICES.md");
// The stage holds only what ships, but for the icon's source.
writeFileSync(join(stage, ".vscodeignore"), "media/*-icon.svg\n");
// Under dist/, not the root: vsce leaves the root's node_modules out once it does not
// ask npm, and npm would reject the SDK's peers missing. The bundles in dist/ find it
// here, as Node resolves a package.
cpSync(join(root, "node_modules", "@anthropic-ai", "claude-agent-sdk"), join(stage, "dist", "node_modules", "@anthropic-ai", "claude-agent-sdk"), { recursive: true });
mkdirSync(out, { recursive: true });
const vsix = join(out, `${manifest.name}-${manifest.version}.vsix`);
// --no-dependencies: the stage already holds what ships, and npm is not asked.
// --skip-license: the extension has no license file; THIRD-PARTY-NOTICES.md ships regardless.
execFileSync(vsce, ["package", "--no-dependencies", "--skip-license", "--out", vsix], { cwd: stage, stdio: ["ignore", "pipe", "inherit"] });
rmSync(stage, { recursive: true, force: true });
console.log(`${vsix} (${(statSync(vsix).size / 1e6).toFixed(1)} MB)`);
