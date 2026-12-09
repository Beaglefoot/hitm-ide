---
id: 20261209-150031
status: replaced by 20261209-152621
date: 2026-12-09
topic: index
origin: session 4bc3f1d6 #2
---
# The index reads the code files Pygments has a lexer for, less vendored and generated code

Besides Markdown, the index reads the code files git lists (tracked, or untracked and
not ignored) that Pygments has a lexer for by file name, prose lexers (Markdown, plain
text, reStructuredText) aside, each under the index's size limit. Code that is not the
project's own is left out: what git attributes call vendored or generated
(`linguist-vendored`, `linguist-generated`), and where they say nothing about
vendored, files in a vendored folder (`vendor/`, `third_party/`, `node_modules/`,
`bower_components/`) and minified ones (`*.min.js`, `*.min.css`), as GitHub's linguist
decides. `linguist-vendored=false` in `.gitattributes` keeps a file. There is no
setting of `terms`' own for it.

## Why
Git already says which files belong to the project, as it does for Markdown. Copied
libraries and generated code are tracked, but their comments are in someone else's
words: counted, they would swell a term's count and flag retired words the team
cannot change. Leaving it to `.gitignore` alone lost because one vendored folder can
add hundreds of places. An exclude list in `terms.json` lost for now: one more setting
to learn, where projects that mark vendored code for GitHub get the attributes free;
it stays an option if they prove not enough. Telling a library apart by where its
symbols are declared needs a language server, which `terms` in a terminal or CI does
not have; a file's path is what it has. A table of extensions of `terms`' own lost to
Pygments' lexers, which read the comments anyway, so a file is read exactly when its
comments can be.
