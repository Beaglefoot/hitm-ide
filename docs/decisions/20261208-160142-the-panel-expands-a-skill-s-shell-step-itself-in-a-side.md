---
id: 20261208-160142
status: active
date: 2026-11-23
topic: side-discussions
---
# The panel expands a skill's shell step itself in a side discussion

Skills with a shell step (`` !`cmd` `` or a ` ```! ` block) work in side discussions:
the panel expands the skill itself. It runs each step in the project folder without
asking and sends Claude the skill's text with the output in place. `/dec` and `/terms`
stay handled by the panel. Personal and project skills and commands are found; skills
from other plugins (`plugin:skill`) still go to Claude as typed.

## Why
Claude Code cannot check the step in permission mode `default`, which side discussions
always use. The step needs no approval because the user typed the command.
