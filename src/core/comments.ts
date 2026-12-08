// The comments of a file in a programming language, so references in code are
// read only where people write prose (P89): each language's line and block
// comments, string literals skipped so that "http://x" is not taken for one, and
// Python's docstrings counted as comments. Everything else is blanked to spaces,
// line breaks kept, so a reference's line and column hold in the file itself.
// Also which lines are a comment and nothing else, for the comment just above
// lines a blame lens is over (P88). Kept free of VS Code: the terms server runs it.

/** A comment marker that runs to the end of the line; SPACED when it must start the line or follow a space (`#` in a shell). */
interface LineMarker {
  open: string;
  spaced?: boolean;
}

interface Syntax {
  line: LineMarker[];
  /** Block comments, and Python's docstrings, which read as comments. */
  block: Array<[string, string]>;
  /** The quotes that open a string literal; a string ends at its quote or the line's end, except a backtick's. */
  strings: string[];
}

const SLASHES: LineMarker[] = [{ open: "//" }];
const C_BLOCK: Array<[string, string]> = [["/*", "*/"]];
const HASH: LineMarker[] = [{ open: "#", spaced: true }];

const C_LIKE: Syntax = { line: SLASHES, block: C_BLOCK, strings: ['"', "'"] };
const JS_LIKE: Syntax = { line: SLASHES, block: C_BLOCK, strings: ['"', "'", "`"] };
const HASH_LIKE: Syntax = { line: HASH, block: [], strings: ['"', "'"] };

/** Each language VS Code names, by its id, and how it writes comments. */
const SYNTAX: Record<string, Syntax> = {
  ...Object.fromEntries(["typescript", "typescriptreact", "javascript", "javascriptreact", "go", "dart"].map((id) => [id, JS_LIKE])),
  ...Object.fromEntries(
    ["java", "c", "cpp", "csharp", "kotlin", "scala", "groovy", "objective-c", "objective-cpp", "proto", "jsonc", "json5", "scss", "less", "zig", "solidity"].map((id) => [id, C_LIKE]),
  ),
  // A Rust char or lifetime ('a) is not a string that runs on.
  rust: { line: SLASHES, block: C_BLOCK, strings: ['"'] },
  swift: { line: SLASHES, block: C_BLOCK, strings: ['"'] },
  css: { line: [], block: C_BLOCK, strings: ['"', "'"] },
  php: { line: [...SLASHES, ...HASH], block: C_BLOCK, strings: ['"', "'"] },
  terraform: { line: [...SLASHES, ...HASH], block: C_BLOCK, strings: ['"'] },
  python: { line: [{ open: "#" }], block: [['"""', '"""'], ["'''", "'''"]], strings: ['"', "'"] },
  ...Object.fromEntries(
    ["shellscript", "ruby", "perl", "r", "yaml", "toml", "dockerfile", "makefile", "coffeescript", "elixir", "julia", "nix", "properties", "cmake", "graphql"].map((id) => [id, HASH_LIKE]),
  ),
  powershell: { line: HASH, block: [["<#", "#>"]], strings: ['"', "'"] },
  sql: { line: [{ open: "--" }], block: C_BLOCK, strings: ["'", '"'] },
  lua: { line: [{ open: "--" }], block: [["--[[", "]]"]], strings: ['"', "'"] },
  haskell: { line: [{ open: "--" }], block: [["{-", "-}"]], strings: ['"'] },
  elm: { line: [{ open: "--" }], block: [["{-", "-}"]], strings: ['"'] },
  ...Object.fromEntries(["clojure", "lisp", "scheme"].map((id) => [id, { line: [{ open: ";" }], block: [], strings: ['"'] }])),
  ini: { line: [{ open: ";", spaced: true }, { open: "#", spaced: true }], block: [], strings: [] },
  ...Object.fromEntries(["latex", "tex", "erlang", "matlab"].map((id) => [id, { line: [{ open: "%" }], block: [], strings: ['"'] }])),
  ...Object.fromEntries(["html", "xml", "svg", "vue", "svelte"].map((id) => [id, { line: [], block: [["<!--", "-->"]], strings: [] }])),
};

const blank = (part: string) => part.replace(/[^\r\n]/g, " ");

/**
 * TEXT with only its comments kept, as LANGUAGE writes them (a VS Code language
 * id), their markers blanked; undefined for a language it does not know.
 */
export function commentsOnly(text: string, language: string): string | undefined {
  return splitComments(text, language)?.comments;
}

/**
 * Which lines of TEXT are a comment and nothing else, markers alone included (a
 * `*\/` or an empty `//`), as LANGUAGE writes them; undefined for a language it
 * does not know. A blank line is not one.
 */
export function commentLines(text: string, language: string): boolean[] | undefined {
  const split = splitComments(text, language);
  if (!split) return undefined;
  const code = split.code.split(/\r\n|\r|\n/);
  return text.split(/\r\n|\r|\n/).map((line, i) => line.trim() !== "" && code[i].trim() === "");
}

/**
 * TEXT twice, each the length of TEXT with line breaks kept: its comments alone,
 * markers blanked; and its code alone, comments and their markers blanked and
 * strings kept.
 */
function splitComments(text: string, language: string): { comments: string; code: string } | undefined {
  const syntax = SYNTAX[language];
  if (!syntax) return undefined;
  let out = "";
  let code = "";
  let i = 0;
  const at = (s: string) => text.startsWith(s, i);
  while (i < text.length) {
    const block = syntax.block.find(([open]) => at(open));
    if (block) {
      const [open, close] = block;
      const end = text.indexOf(close, i + open.length);
      const stop = end < 0 ? text.length : end;
      const next = end < 0 ? text.length : end + close.length;
      out += blank(open) + text.slice(i + open.length, stop) + blank(text.slice(stop, next));
      code += blank(text.slice(i, next));
      i = next;
      continue;
    }
    const line = syntax.line.find((m) => at(m.open) && (!m.spaced || i === 0 || /\s/.test(text[i - 1])));
    if (line) {
      const end = text.slice(i).search(/\r|\n/);
      const stop = end < 0 ? text.length : i + end;
      out += blank(line.open) + text.slice(i + line.open.length, stop);
      code += blank(text.slice(i, stop));
      i = stop;
      continue;
    }
    const quote = syntax.strings.find((q) => at(q));
    if (quote) {
      let j = i + 1;
      while (j < text.length && text[j] !== quote && (quote === "`" || (text[j] !== "\n" && text[j] !== "\r"))) j += text[j] === "\\" ? 2 : 1;
      const stop = Math.min(text[j] === quote ? j + 1 : j, text.length);
      out += blank(text.slice(i, stop));
      code += text.slice(i, stop);
      i = stop;
      continue;
    }
    out += text[i] === "\n" || text[i] === "\r" ? text[i] : " ";
    code += text[i];
    i++;
  }
  return { comments: out, code };
}
