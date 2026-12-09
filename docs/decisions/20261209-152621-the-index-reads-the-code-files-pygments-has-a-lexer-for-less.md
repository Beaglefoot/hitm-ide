---
id: 20261209-152621
status: active
date: 2026-12-09
topic: index
origin: session 4bc3f1d6 #6
---
# The index reads the code files Pygments has a lexer for, less what git says is not the project's own

Besides Markdown, the index reads the code files git lists (tracked, or untracked and
not ignored) that Pygments has a lexer for by file name, prose lexers (Markdown, plain
text, reStructuredText) aside, each under the index's size limit. Code that is not the
project's own is what git says is not: ignored files and the contents of submodules,
which git does not list, and files git attributes call vendored or generated
(`linguist-vendored`, `linguist-generated`), as GitHub's linguist reads them. No
folder name is guessed at: a `vendor/` folder git lists and no attribute flags is
read, so a team's own `vendors/` counts. There is no setting of `terms`' own for it.

## Why
Git already says which files belong to the project, as it does for Markdown. External
libraries are almost always ignored (`node_modules/`, virtualenvs) or pulled in as
submodules, so git leaves them out without help; a tracked copy (Go's committed
`vendor/`, a copied-in `third_party/`) is rare, and a line in `.gitattributes` flags
it, as projects already do for GitHub's language statistics. Default folder names, as
linguist guesses them (`vendor/`, `third_party/`, `*.min.js`), were tried first and
dropped: they help only in that rare case, and can silently hide a team's own code in
a folder that happens to share the name, with nothing to say why. An exclude list in
`terms.json` lost as one more setting to learn. Telling a library apart by where its
symbols are declared needs a language server, which `terms` in a terminal or CI does
not have. A table of extensions of `terms`' own lost to Pygments' lexers, which read
the comments anyway, so a file is read exactly when its comments can be.
