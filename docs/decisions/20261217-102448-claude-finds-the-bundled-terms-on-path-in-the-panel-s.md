---
id: 20261217-102448
status: active
date: 2026-12-17
topic: terms
origin: session ba018f58 #3
---
# Claude finds the bundled `terms` on PATH in the panel's sessions and VS Code's terminals, and nothing is linked into the home folder

The extension puts its `dist/bin` first on PATH in the Claude sessions its panel
starts (the Agent SDK's `env` option) and in VS Code's integrated terminals (the
terminal environment API), so Claude's own `terms` calls there run the copy the
extension runs. It writes nothing to the home folder and leaves a `~/.local/bin/terms`
link the terms plugin made as it is. Claude run in a terminal outside VS Code gets
`terms` from the plugin, as before.

## Why
Claude and the editor should count words with the same copy, which is what the
extension always runs. Four ways were weighed:

- A `~/.local/bin/terms` link made when none is there writes to the home folder
  unasked, and fights the terms plugin's SessionStart hook, which points any existing
  link back at the plugin's copy every session.
- Loading the bundled plugin into the panel's sessions would bring the skill and hooks
  too, but its SessionStart hook makes that same link, and a user who also has the
  plugin installed would get every hook twice.
- An install the user asks for adds the step the bundling exists to remove, and then
  has the same conflict as the link.
- PATH in the processes the extension starts changes nothing on disk and cannot
  conflict with the plugin. Its limit, terminals outside VS Code, is covered by the
  plugin.
