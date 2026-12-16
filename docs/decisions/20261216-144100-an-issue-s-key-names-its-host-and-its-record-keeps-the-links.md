---
id: 20261216-144100
status: active
date: 2026-12-16
topic: tickets
origin: session f4dc8cb2 #45
---
# An issue's key names its host, and its record keeps the links GitHub or GitLab gives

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
