"""The references provider of the `places` index: where ADRs, tickets and issues, and
document items are cited.

ADR 20261221-084942: references is one of the indexer's providers, with the rules the
panel and the terms server read references with (`Scanner` and `DocumentReferences` in
src/core/markup.ts), ported here. A file of cases both test suites run,
references_cases.json, keeps the two in step.

ADR 20261221-091336: a provider judges each file on its own. What depends on the
project as a whole or on a user's settings is left to whoever reads the index: it
records every word shaped like a ticket key (`UTF-8` too), every word shaped like a
document item (`P13`), whether or not a file defines it, and every `ADR id`, whether
or not its file exists. Its key for the whole project is the clone's `origin` remote,
which issue keys are made from; a file has no key of its own.

A place is [line, column, text as typed, key, flags...]; the flag `plain` marks a form
that counts only where its item exists (`P13`, `ADR id`, `DESIGN.md#outline`), `bare`
an issue written as `#12`. Keys:

  adr:20261221-084942                 [[adr:20261221-084942]], ADR 20261221-084942
  P13                                 [[P13]], [[p013]], P13 (plain)
  DESIGN#outline, DESIGN.md#outline   a heading: its file as written, resolved against
                                      the citing file's folder when it starts with ./
                                      or ../, and its anchor
  PLT-12                              a ticket key, as written
  github.com/o/r#12, host/g/p!4, host/g&6
                                      an issue, a merge request or an epic: owner/repo#12
                                      and #12 from the origin remote, a link by its shape
"""
from __future__ import annotations

import functools
import posixpath
import re
import subprocess
from typing import NamedTuple

NAME = "references"
VERSION = 1

# --- the forms, as src/core/markup.ts writes them -----------------------------------
#
# JavaScript's \p{L}\p{N}_ is Python's \w; the alternatives are tried at each place in
# the order the panel's scanner tries them, so the same text wins at the same place.

WIKI = r"\[\[(?:[^\[\]\n]{1,80})\]\]"
NAME_ = r"(?:[\w@-][\w.@-]*\.[A-Za-z]\w{0,7}|\.[A-Za-z_](?:[\w.@-]*[\w@-])?)"
FILE = rf"(?:~/|\.{{1,2}}/|/)?(?:[\w.@-]+/)*{NAME_}"
PATH = rf"(?:{FILE}):\d+(?::\d+)?"
ANCHOR = rf"{FILE}#[\w-]+"
SEGMENT = r"\.?[\w@-](?:[\w.@-]*[\w@-])?"
MENTION = rf"@(?:\"[^\"\n]{{1,200}}\"|(?:~/|\.{{1,2}}/|/)?{SEGMENT}(?:/{SEGMENT})*/?)"
TICKET = r"[A-Z][A-Z0-9]{1,9}-\d{1,7}"
ADR = r"ADR[  ]\d{8}-\d{6}"
# Any prefix a file could define (`- [ ] P13: …`), less the panel's own D, T, M and S.
ITEM = r"(?![DTMS]\d)[A-Z]{1,6}\d{1,5}"
NOT_WORD_BEFORE = r"(?<![\w/.~-])"
NOT_WORD_AFTER = r"(?!\w)"
NOT_BARE_BEFORE = r"(?<![\w/.~&#!-])"
QUALIFIED_ISSUE = r"(?:[\w.-]+/)+[\w.-]+[#!]\d{1,7}"
BARE_ISSUE = r"[#!]\d{1,7}"
ISSUE_URL = r"https?://[\w.-]+(?::\d+)?/(?:[\w.-]+/)+(?:issues|pull|merge_requests|work_items|epics)/\d{1,9}"

WHOLE_ANCHOR = re.compile(rf"({FILE})#([\w-]+)")
CODE_SPAN = re.compile(r"`[^`\n]*`")
FENCE = re.compile(r"^ {0,3}(`{3,}|~{3,})")
MARKDOWN = re.compile(r"\.(?:md|markdown)$", re.I)


class Origin(NamedTuple):
    """The repository the clone's `origin` remote points at."""
    host: str
    path: str
    github: bool  # github.com; any other host is read as GitLab, where groups nest and `!12` is a merge request


def parse_remote(url: str) -> Origin | None:
    """Where an origin URL points: git@host:path.git, ssh://git@host:22/path, https://host/path.git."""
    u = url.strip()
    m = re.match(r"^[a-z][a-z0-9+.-]*://(?:[^@/]+@)?([\w.-]+)(?::\d+)?/(.+?)(?:\.git)?/?$", u, re.I) \
        or re.match(r"^(?:[^@\s/]+@)?([\w.-]+):(.+?)(?:\.git)?/?$", u)
    if not m:
        return None
    host = m.group(1).lower()
    return Origin(host, m.group(2).lstrip("/"), host == "github.com")


def origin_of(root: str) -> Origin | None:
    try:
        out = subprocess.run(["git", "-C", root, "remote", "get-url", "origin"],
                             capture_output=True, text=True, timeout=5)
    except (OSError, subprocess.SubprocessError):
        return None
    return parse_remote(out.stdout) if out.returncode == 0 else None


@functools.cache
def pattern(origin: Origin | None) -> re.Pattern:
    """The forms in the order the panel's scanner tries them; issues written short only
    with an origin to name their repository."""
    issues = [rf"(?P<issue_url>{ISSUE_URL}){NOT_WORD_AFTER}"]
    if origin:
        issues.append(rf"{NOT_WORD_BEFORE}(?P<issue>{QUALIFIED_ISSUE}){NOT_WORD_AFTER}")
        # The panel's scanner matches a bare #12 in a file too, and leaves it out after.
        issues.append(rf"{NOT_BARE_BEFORE}(?P<bare>{BARE_ISSUE}){NOT_WORD_AFTER}")
    parts = [
        rf"(?P<wiki>{WIKI})",
        *issues,
        rf"{NOT_WORD_BEFORE}(?P<adr>{ADR}){NOT_WORD_AFTER}",
        rf"{NOT_WORD_BEFORE}(?P<item>{ITEM}){NOT_WORD_AFTER}",
        rf"{NOT_WORD_BEFORE}(?P<anchor>{ANCHOR}){NOT_WORD_AFTER}",
        rf"{NOT_WORD_BEFORE}(?P<mention>{MENTION})(?!\w|:\d)",
        rf"{NOT_WORD_BEFORE}(?P<path>{PATH}){NOT_WORD_AFTER}",
        rf"{NOT_WORD_BEFORE}(?P<ticket>{TICKET}){NOT_WORD_AFTER}",
        rf"{NOT_WORD_BEFORE}(?P<file>{FILE})(?!\w|:\d)",
    ]
    return re.compile("|".join(parts), re.I)


# --- what a form names --------------------------------------------------------------

def slug(heading: str) -> str:
    """A heading's anchor as GitHub makes it (src/core/documents.ts, slug)."""
    text = re.sub(r"\[([^\]\n]*)\]\([^)\n]*\)", r"\1", heading).replace("`", "").strip().lower()
    return re.sub(r"\s", "-", re.sub(r"[^\w\s-]", "", text))


def heading_file(written: str, citing: str | None) -> str:
    """The file part of a heading reference. ADR 20261221-091336 (amended): a path
    written from here (./x.md, ../x.md) is resolved against the citing file's folder;
    any other name is kept as written, for the reader to resolve against the
    project's files."""
    name = re.sub(r"/+", "/", written)
    if citing is not None and name.startswith(("./", "../")):
        joined = posixpath.normpath(posixpath.join(posixpath.dirname(citing), name))
        return name if joined.startswith("../") else joined
    return name[2:] if name.startswith("./") else name


def item_key(prefix: str, digits: str) -> str:
    return f"{prefix.upper()}{int(digits)}"


def adr_key(text: str) -> str | None:
    m = re.fullmatch(r"adr(?::\s*|[  ])(\d{8}-\d{6})", text.strip(), re.I)
    return f"adr:{m.group(1)}" if m else None


def wiki(inner: str, citing: str | None) -> tuple[str, list[str]] | None:
    """What [[INNER]] names among what this provider records, as the panel resolves it:
    the session's own T1, M7, S2 and D3 come first and are left out, as is a term."""
    label = inner.strip()
    if re.fullmatch(r"(?:[TMSD]|#)\d+", label, re.I):
        return None
    if re.match(r"adr:", label, re.I):
        key = adr_key(label)
        if key:
            return key, []
    if m := re.fullmatch(r"([A-Za-z]{1,6})(\d{1,9})", label):
        return item_key(m.group(1), m.group(2)), []
    hash_at = label.find("#")
    if hash_at > 0:
        return f"{heading_file(label[:hash_at], citing)}#{slug(label[hash_at + 1:])}", []
    return None


def issue_from_url(url: str) -> str | None:
    """An issue's key by its link's shape: GitLab's have a `/-/` (and an epic's `groups/`),
    GitHub's are owner/repo/issues/12 or /pull/12. ADR 20261221-091336 (amended): no
    list of hosts is asked; the reader keeps the hosts it knows as a forge."""
    m = re.match(r"https?://([\w.-]+)(?::\d+)?(/[^?#]*)", url, re.I)
    if not m:
        return None
    host, segs = m.group(1).lower(), [s for s in m.group(2).split("/") if s]
    if "-" in segs:
        dash = segs.index("-")
        if dash < 1 or len(segs) < dash + 3 or not segs[dash + 2].isdigit():
            return None
        n, what = int(segs[dash + 2]), segs[dash + 1]
        if what == "epics" and segs[0] == "groups":
            return f"{host}/{'/'.join(segs[1:dash])}&{n}"
        path = "/".join(segs[:dash])
        if what in ("issues", "work_items"):
            return f"{host}/{path}#{n}"
        return f"{host}/{path}!{n}" if what == "merge_requests" else None
    if len(segs) >= 4 and segs[2] in ("issues", "pull") and segs[3].isdigit():
        return f"{host}/{segs[0]}/{segs[1]}#{int(segs[3])}"
    return None


def issue_written(raw: str, origin: Origin) -> tuple[str, bool] | None:
    """The key of owner/repo#12, group/project!4 or #12 in the origin's host, and whether
    it was bare; as src/core/issues.ts, issueRef, reads it."""
    m = re.fullmatch(r"(?:(.+))?([#!])(\d+)", raw)
    if not m:
        return None
    path, sep, n = m.groups()
    if sep == "!" and origin.github:
        return None
    if path and origin.github and len(path.split("/")) != 2:
        return None
    return f"{origin.host}/{path or origin.path}{sep}{int(n)}", not path


# --- reading a text -----------------------------------------------------------------

def outside_fences(text: str) -> list[str]:
    """TEXT's lines with those in code fences blanked (src/core/documents.ts, outsideFences)."""
    fence, out = "", []
    for line in re.split(r"\r?\n", text):
        m = FENCE.match(line)
        if fence:
            if m and m.group(1)[0] == fence[0] and len(m.group(1)) >= len(fence):
                fence = ""
            out.append("")
        elif m:
            fence = m.group(1)
            out.append("")
        else:
            out.append(line)
    return out


def anchor_place(raw: str, citing: str | None) -> tuple[str, list[str]] | None:
    m = WHOLE_ANCHOR.fullmatch(raw)
    return (f"{heading_file(m.group(1), citing)}#{m.group(2).lower()}", ["plain"]) if m else None


def found(m: re.Match, origin: Origin | None, citing: str | None, messages: bool) -> tuple[str, list[str]] | None:
    """The key and flags of what the scanner matched, or None for a form this provider
    does not record (a mention, a path, a file) or one written in the wrong case."""
    g = m.lastgroup
    raw = m.group(g)
    if g == "wiki":
        return wiki(raw[2:-2], citing)
    if g == "issue_url":
        key = issue_from_url(raw)
        return (key, []) if key else None
    if g in ("issue", "bare"):
        # docs/notes.md#12 is a heading of a Markdown file, not an issue in a repository called docs/notes.md.
        path = re.sub(r"[#!]\d+$", "", raw)
        if path and MARKDOWN.search(path):
            return anchor_place(raw, citing)
        got = issue_written(raw, origin) if origin else None
        # ADR 20261221-084942 (amended): a bare #12 counts in a message, as the panel links it, not in a file.
        if not got or (got[1] and not messages):
            return None
        return got[0], ["bare"] if got[1] else []
    if g == "adr":
        return (adr_key(raw), ["plain"]) if raw.startswith("ADR") else None
    if g == "item":
        # ADR 20261216-144047: a plain item or ADR counts only in capitals.
        if raw != raw.upper():
            return None
        m2 = re.fullmatch(r"([A-Z]+)(\d+)", raw)
        return item_key(m2.group(1), m2.group(2)), ["plain"]
    if g == "anchor":
        return anchor_place(raw, citing)
    if g == "ticket":
        # The pattern ignores case for the other forms; a ticket key needs capitals.
        return (raw, []) if re.fullmatch(TICKET, raw) else None
    return None


def find(text: str, kind: str, path: str | None, origin: Origin | None) -> list[list]:
    """The places in TEXT, a "markdown" file, a code file's "comment"s or a "message":
    each [line, column, text as typed, key, flags...], lines from 1.

    ADR 20261208-160200: fenced code is code, and inline code counts only when it is
    wholly a heading (`DESIGN.md#outline`). A message is read by the panel's rules
    (a bare #12 counts there), a file by the documents' (it does not)."""
    messages = kind == "message"
    scanner = pattern(origin)
    out: list[list] = []
    for n, line in enumerate(outside_fences(text), 1):
        codes: list[list] = []

        def blank(span: re.Match, n: int = n, codes: list[list] = codes) -> str:
            got = anchor_place(span.group()[1:-1], path)
            if got:
                codes.append([n, span.start() + 1, span.group()[1:-1], got[0], *got[1]])
            return " " * len(span.group())

        prose = CODE_SPAN.sub(blank, line)
        for m in scanner.finditer(prose):
            got = found(m, origin, path, messages)
            if got:
                out.append([n, m.start(), m.group(), got[0], *got[1]])
        out += codes
    return sorted(out, key=lambda p: (p[0], p[1]))


class Reader:
    def __init__(self, root: str, state: dict) -> None:
        self.origin = origin_of(root)
        self.key = f"{self.origin.host}/{self.origin.path}" if self.origin else ""
        self.state: dict = {}

    def file_key(self, path: str) -> str:
        return ""

    def places(self, text: str, kind: str, path: str | None) -> list[list]:
        return find(text, kind, path, self.origin)


def reader(root: str, state: dict) -> Reader:
    return Reader(root, state)
