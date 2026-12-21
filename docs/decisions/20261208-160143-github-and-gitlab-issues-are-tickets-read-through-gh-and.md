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

## Amended 2026-12-16

origin: session f4dc8cb2 #45

**An issue's key names its host, and its record keeps the links GitHub or GitLab gives**

An issue's key names its host (`github.com/owner/repo#123`, `host/group/project!45`,
`host/group&6` for an epic), so every form of it cites one record; it is shown short:
`#123` in origin's repository, `owner/repo#123` on its host.

Its record keeps, on GitHub, the parent, sub-issues and the pull requests that close
it; on GitLab, the epic as parent, related issues, and the merge requests that close
it. Pull and merge requests get records too, with their status (open, draft, merged,
closed) and the issues they close. An issue's status is Open or Closed, with the
reason when it was not planned or a duplicate.

## Why
`#123` means different issues in different repositories, so the record's key must
name the host and repository; shown short, it reads as people write it. The links
kept are the ones each host gives in its answer for the issue.

Written from DESIGN.md, where it was settled in commit 29d64fc (P61).
