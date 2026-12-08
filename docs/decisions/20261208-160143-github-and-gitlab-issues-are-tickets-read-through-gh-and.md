---
id: 20261208-160143
status: active
date: 2026-11-23
topic: tickets
---
# GitHub and GitLab issues are tickets, read through `gh` and `glab`

GitHub and GitLab issues are tickets too. The host comes from the workspace's `origin`
remote: github.com is read through `gh`, a GitLab host `glab` is logged in to through
`glab`. The summary model then writes the gist from the title, status and body, with
no tools. Every cited issue is read automatically.

Reference forms: `owner/repo#123` (`group/subgroup/project#123` on GitLab) and links to
an issue, pull request, merge request or epic always count. A bare `#123` means
origin's repository, and is shown as an issue only once the host says it exists: until
then it reads as text. GitLab adds `!123` and `group/project!123` for merge requests.
A short form always means origin's host; only a full link points at another one.

## Why
`gh` and `glab` cost no tokens, so every cited issue can be read. A bare `#2` is often
a step or a colour, and waiting for the host keeps such a one from ever being
recorded.
