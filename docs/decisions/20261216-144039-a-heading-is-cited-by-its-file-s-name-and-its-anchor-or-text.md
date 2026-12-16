---
id: 20261216-144039
status: active
date: 2026-12-16
topic: references
origin: session f4dc8cb2 #27
---
# A heading is cited by its file's name and its anchor or text, and one no project file has is red

A heading is cited as `[[DESIGN#outline]]`, by the file's name (its path when two
files share the name) and the heading's anchor (as GitHub makes it) or text, and is
shown as the heading; as `DESIGN.md#outline`, plainly or in inline code; or as a
Markdown link to it, as PLAN.md links its sections. A heading no project file has is
red; a path and anchor in a file that is not one of the project's Markdown files stays
a file link. The sections of `GLOSSARY.md` are heading references like any other.

A missing heading is found when the reference is drawn, not by the rule other missing
items follow (ADR 20261208-160133), since a project may have thousands of headings;
the page draws the conversation again when a Markdown file changes.

## Why
The file's name is how people already speak of a document, and GitHub's anchor is the
form its links already use, so a citation reads the same in HITM, on GitHub and in a
terminal. Checking every heading in advance would cost more than the rare missing
one, so it is checked where it shows.

Written from DESIGN.md, where it was settled in commit e220f6f (P69).
