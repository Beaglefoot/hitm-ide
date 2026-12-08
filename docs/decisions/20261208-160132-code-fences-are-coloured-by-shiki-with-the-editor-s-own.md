---
id: 20261208-160132
status: active
date: 2026-11-18
topic: conversation-panel
---
# Code fences are coloured by Shiki with the editor's own theme

Code fences take the editor's own colour theme. The extension finds the active theme's
file among the installed extensions (built-in themes are extensions too), follows its
includes and adds the user's `editor.tokenColorCustomizations`; the page colours fences
with Shiki, which reads a VS Code theme as it is and splits code with the same TextMate
grammars as the editor. Changing the theme or the customizations recolours the panels
at once.

The active theme is the `workbench.colorTheme` setting, unless VS Code shows another
kind of theme (light, dark, high contrast) because it follows the OS; then the
preferred theme for that kind. If neither can be read, VS Code's default theme for the
kind.

Only a fence tagged with a language is coloured, in any language Shiki has, by name or
alias (`ts`, `sh`, `py`, ...). An untagged, `text` or unknown fence stays plain.

A grammar loads the first time a fence asks for it, not with the page: the fence shows
plain for that moment, then the conversation is drawn again.

## Why
A fence looks as the same code does in an editor tab, except for the semantic
colouring some language servers add there. A webview cannot read the editor's token
colours itself, which is why the theme file is read. Highlight.js with colours picked
from the theme was turned down: its tokens differ from the editor's, so the same code
would still look different. Guessing a fence's language colours output and prose as if
they were code. Bundling the common grammars up front cost about 3 MB of script on
every panel open; loaded lazily, every language costs nothing until used.
