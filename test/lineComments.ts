// What `terms comments` gives for the tests' code: line comments kept, at their
// places, their marker and everything else blanked. The tests' code has line
// comments only; `terms` reads real files with Pygments (src/core/commentReader.ts).

/** TEXT with only what follows MARKER on each line kept, outside a string. */
export function lineComments(text: string, marker = "//"): string {
  return text
    .split("\n")
    .map((line) => {
      let quote = "";
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (quote) {
          if (c === "\\") i++;
          else if (c === quote) quote = "";
        } else if (c === '"' || c === "'" || c === "`") quote = c;
        else if (line.startsWith(marker, i)) return " ".repeat(i + marker.length) + line.slice(i + marker.length);
      }
      return " ".repeat(line.length);
    })
    .join("\n");
}
