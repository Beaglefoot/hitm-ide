// Writes THIRD-PARTY-NOTICES.md: the license of every package the bundles took code
// from, read from esbuild's metafiles, and of what ships beside them unbundled (the
// Agent SDK, Pygments, the Python port of the stemmers).
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const LICENSE_FILE = /^(licen[cs]e|copying|notice)(\.|-|$)/i;

/** The package folder an esbuild input path sits in, as node_modules/<name> or node_modules/@scope/<name>. */
function packageDir(input) {
  const match = input.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//);
  return match?.[1];
}

function licenseOf(dir) {
  const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const files = readdirSync(dir).filter((name) => LICENSE_FILE.test(name)).sort();
  const texts = files.map((name) => readFileSync(join(dir, name), "utf8").trim());
  const license = typeof manifest.license === "string" ? manifest.license : manifest.license?.type ?? "see its package";
  const repository = typeof manifest.repository === "string" ? manifest.repository : manifest.repository?.url;
  // Where its source is, which EPL-2.0 (elkjs) asks a distribution in object form to say.
  const source = (repository ?? manifest.homepage ?? "").replace(/^git\+/, "").replace(/^github:/, "https://github.com/").replace(/\.git$/, "") || undefined;
  return { name: manifest.name, version: manifest.version, license, texts, source };
}

/** The license files inside a wheel, which ships as it is. */
function wheelLicense(wheel, name, version, license) {
  const list = execFileSync("unzip", ["-Z1", wheel], { encoding: "utf8" }).split("\n");
  const texts = list
    .filter((path) => /\.dist-info\/licenses\/LICENSE/i.test(path))
    .map((path) => execFileSync("unzip", ["-p", wheel, path], { encoding: "utf8" }).trim());
  return { name, version, license, texts };
}

function section({ name, version, license, texts, note, source }) {
  const body = texts.length ? texts.map((text) => "```text\n" + text + "\n```").join("\n\n") : `License: ${license}, as its package.json says; it ships no license file.`;
  const where = source ? `Source: ${source}\n\n` : "";
  return `## ${name} ${version}\n\n${note ? note + "\n\n" : ""}License: ${license}\n\n${where}${body}\n`;
}

/** METAFILES are esbuild's, one per bundle; OUT the file to write. */
export function writeNotices(metafiles, out) {
  const dirs = new Set();
  for (const metafile of metafiles) {
    for (const input of Object.keys(metafile.inputs)) {
      const dir = packageDir(input);
      if (dir) dirs.add(dir);
    }
  }
  const bundled = new Map();
  for (const dir of dirs) {
    const entry = licenseOf(dir);
    bundled.set(`${entry.name}@${entry.version}`, entry);
  }
  const sdk = licenseOf("node_modules/@anthropic-ai/claude-agent-sdk");
  const stemmers = licenseOf("node_modules/@orama/stemmers");
  const wheel = readdirSync("tools/places/scripts/vendor").find((name) => name.startsWith("pygments-"));
  const pygmentsVersion = wheel.split("-")[1];
  const beside = [
    { ...sdk, note: "Ships unbundled, in `dist/node_modules`, without a Claude Code binary: HITM runs the Claude Code installed on the machine." },
    { ...wheelLicense(`tools/places/scripts/vendor/${wheel}`, "Pygments", pygmentsVersion, "BSD-2-Clause"), source: "https://github.com/pygments/pygments", note: "Ships as its wheel, in `dist/bin/vendor`." },
    { ...stemmers, name: `${stemmers.name} (Python port)`, note: "`terms` carries a Python port of its English and Russian stemmers, in `dist/bin/terms_core.py`." },
  ];
  const sorted = [...bundled.values()].sort((a, b) => a.name.localeCompare(b.name));
  const text = [
    "# Third-party notices",
    "",
    "HITM includes the software below. The bundles in `dist/` hold code from the first group; the second ships beside them.",
    "",
    "# Bundled",
    "",
    ...sorted.map(section),
    "# Shipped beside the bundles",
    "",
    ...beside.map(section),
  ].join("\n");
  writeFileSync(out, text);
  return sorted.length + beside.length;
}
