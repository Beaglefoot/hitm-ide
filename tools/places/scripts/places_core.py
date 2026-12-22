"""places: where things are mentioned in a project, kept in one local index.

The index reads the project's Markdown files, the comments of its code files and the
transcripts Claude Code keeps for it, in one pass, and keeps what it finds in
.claude/hitm/index.json, excluded from git. What counts as a place is its providers'
to say: modules named `places_provider_*`, found beside this one, in the other tools'
folders beside it, or wherever Python finds modules. The terms provider finds the
words of the term list; others find what they are written for. A run reads only what
changed: a file whose size, time or hash moved, what a transcript added since, and,
for one provider, whatever its rules or inputs changed.

ADR 20261221-084942: one indexer, with terms and references as its providers.
ADR 20261221-090246: a Python tool of its own, reading code comments with Pygments.
ADR 20261221-090252: files and transcripts in one run, in .claude/hitm/index.json.

usage: places [-d DIR] COMMAND
  places index              bring the index up to date and say what it holds
  places where KEY...       every place a provider recorded for KEY (a word of the
                            term list, ...), in files, then in conversations
  places search [--json] TEXT...
                            the messages of this project's conversations that hold
                            TEXT, any case, newest session first: a line each, or
                            with --json a JSON object a line {"session", "message",
                            "label", "who", "line", "column", "text", "modified"}
  places view SESSION...    each session's transcript as the text a place in it is
                            shown in, as JSON: {SESSION: {"text", "messages"}},
                            MESSAGES each message's [id, first line], lines from 0
  places comments [--language ID] PATH...
                            each file's comments as JSON: {"path", "language",
                            "text"}, TEXT the file with everything but its comments
                            blanked; null for a file that is not code
  places comments --text - [--language ID] PATH
                            the same for the text on stdin, read as the file PATH
  places comments --serve   answer one JSON request {"id", "path", "text",
                            "language"} a line, for an editor's server
  places language PATTERN NAME
                            save in .gitattributes that files matching PATTERN
                            are read as the lexer NAME (`places language '*.fs' F#`)
"""
from __future__ import annotations

import fnmatch
import functools
import glob
import hashlib
import importlib
import json
import os
import pkgutil
import re
import stat
import subprocess
import sys
from typing import Any, NamedTuple

INDEX_FILE = os.path.join(".claude", "hitm", "index.json")
OLD_INDEX_FILE = os.path.join(".claude", "terms.index.json")  # where `terms` kept it before
VERSION = 1  # how the index is laid out and files are read; a change starts it over
MAX_SIZE = 2 * 1024 * 1024  # a larger file is left out
HERE = os.path.dirname(os.path.realpath(__file__))
VENDOR = os.path.join(HERE, "vendor")


class Refused(Exception):
    """A request a command turns down, said to the user under the command's name."""


# --- project and storage ------------------------------------------------------------

def rev_parse(start: str, *args: str) -> str | None:
    """Output of `git rev-parse ARGS` run in START, or None when git fails."""
    try:
        out = subprocess.run(["git", "-C", start, "rev-parse", *args],
                             capture_output=True, text=True, timeout=5)
    except (OSError, subprocess.SubprocessError):
        return None
    return out.stdout.strip() if out.returncode == 0 else None


def project_root(start: str) -> str:
    """The main checkout of the git repository containing START, so subdirectories
    and worktrees share one index; START itself outside git."""
    common = rev_parse(start, "--path-format=absolute", "--git-common-dir")
    if common and os.path.basename(common) == ".git":
        return os.path.dirname(common)
    return rev_parse(start, "--show-toplevel") or os.path.realpath(start)


def read_text(path: str) -> str | None:
    try:
        with open(path, encoding="utf-8") as f:
            return f.read()
    except (OSError, UnicodeDecodeError):
        return None


def read_json(path: str) -> Any:
    """PATH's JSON, or None when it is missing or unreadable: the index is rebuilt from
    the files, so a damaged one is only read again."""
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def write_json(path: str, obj: Any) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + ".tmp", "w", encoding="utf-8") as f:
        json.dump(obj, f, indent=2, ensure_ascii=False)
        f.write("\n")
    os.replace(path + ".tmp", path)


def git_exclude(root: str, line: str, keep: bool) -> None:
    """Add LINE to this clone's .git/info/exclude, or with KEEP false take it out."""
    common = rev_parse(root, "--path-format=absolute", "--git-common-dir")
    if not common:
        return
    exclude = os.path.join(common, "info", "exclude")
    text = read_text(exclude) or ""
    lines = text.splitlines()
    if keep and line not in lines:
        os.makedirs(os.path.dirname(exclude), exist_ok=True)
        with open(exclude, "a", encoding="utf-8") as f:
            f.write(("\n" if text and not text.endswith("\n") else "") + line + "\n")
    elif not keep and line in lines:
        with open(exclude, "w", encoding="utf-8") as f:
            f.write("".join(f"{x}\n" for x in lines if x != line))


def git_line(path: str) -> str:
    return "/" + path.replace(os.sep, "/")


# --- code comments ------------------------------------------------------------------
#
# A code file is read in its comments only, found by Pygments' lexer for it (bundled
# in vendor/ as its wheel): its comments and docstrings, the markers that open and
# close them blanked, everything else blanked, line breaks kept, so a place's line and
# column hold in the file itself. The editor's terms server asks for them with
# `places comments --serve`, so both read the same comments.

PROSE_LEXERS = ("Markdown", "Text only", "reStructuredText")  # read whole, not as code


COMMENT_MARKS = "/*#;%-!<>{}[]=\"'"  # what opens or closes a comment: `//`, `/*`, `"""`, `<!--`, `--[[`


@functools.cache
def pygments_lexers():
    """Pygments' lexers module, from the bundled wheel."""
    wheels = sorted(f for f in os.listdir(VENDOR) if f.startswith("pygments-") and f.endswith(".whl")) \
        if os.path.isdir(VENDOR) else []
    if wheels and os.path.join(VENDOR, wheels[-1]) not in sys.path:
        sys.path.insert(0, os.path.join(VENDOR, wheels[-1]))
    import pygments.lexers
    return pygments.lexers


@functools.cache
def code_names() -> tuple[set[str], set[str], re.Pattern | None]:
    """The file names Pygments has a lexer for, other than prose: whole names, endings
    (`.py`), and the other patterns as one regex; matched as Pygments matches them,
    without loading a lexer."""
    pygments_lexers()
    from pygments.lexers._mapping import LEXERS
    whole, endings, other = set(), set(), []
    for _, name, _, filenames, _ in LEXERS.values():
        if name in PROSE_LEXERS:
            continue
        for p in filenames:
            if not re.search(r"[*?\[]", p):
                whole.add(p)
            elif re.fullmatch(r"\*\.[^*?\[\]]+", p):
                endings.add(p[1:])
            else:
                other.append(fnmatch.translate(p))
    return whole, endings, re.compile("|".join(other)) if other else None


def is_code(path: str) -> bool:
    """Whether Pygments has a lexer for PATH's name that is not one of prose."""
    base = path.replace(os.sep, "/").rsplit("/", 1)[-1]
    whole, endings, other = code_names()
    if base in whole:
        return True
    i = base.find(".")
    while i >= 0:
        if base[i:] in endings:
            return True
        i = base.find(".", i + 1)
    return bool(other and other.match(base))


def _is_comment(token) -> bool:
    from pygments.token import Comment, String
    return (token in Comment and token not in Comment.Preproc and token not in Comment.PreprocFile
            and token not in Comment.Hashbang) or token in String.Doc


def _unmarked(comment: str) -> str:
    """COMMENT with the markers that open and close it blanked."""
    end = len(comment.rstrip())
    lead = end - len(comment[:end].lstrip(COMMENT_MARKS))
    tail = end - len(comment[:end].rstrip(COMMENT_MARKS)) if lead < end else 0
    return " " * lead + comment[lead:end - tail] + " " * tail + comment[end:]


class CodeComments(NamedTuple):
    """A code file's comments, as a lexer read them."""
    text: str  # the file with everything but its comments blanked, at their places
    language: str  # the lexer's name
    undecided: list[str]  # the lexers that claim its name and read it differently, when no attribute chose


ASK_GIT = object()  # comments_of asks git for the file's linguist-language attribute


def claimants(path: str) -> list[type]:
    """The lexers whose file names match PATH's name, prose aside, as Pygments matches them."""
    lexers = pygments_lexers()
    from pygments.lexers._mapping import LEXERS
    base = os.path.basename(path)
    names = [name for _, name, _, filenames, _ in LEXERS.values()
             if name not in PROSE_LEXERS and any(fnmatch.fnmatchcase(base, p) for p in filenames)]
    return [lexers.find_lexer_class(n) for n in dict.fromkeys(names)]


def _same(a: str) -> str:
    return re.sub(r"[\s_-]+", "", a.lower())


def lexer_named(name: str | None, among: list[type]) -> type | None:
    """The lexer of AMONG that NAME names, by its name or an alias, spaces and hyphens aside
    (`F#`, `fsharp`, `Rocq-Prover`)."""
    if not name:
        return None
    want = _same(name)
    return next((c for c in among if _same(c.name) == want or want in {_same(a) for a in c.aliases}), None)


def language_attribute(path: str) -> str | None:
    """PATH's `linguist-language` in git attributes, or None."""
    full = os.path.abspath(path)
    try:
        out = subprocess.run(["git", "-C", os.path.dirname(full), "check-attr", "linguist-language", "--", full],
                             capture_output=True, text=True, timeout=10)
    except (OSError, subprocess.SubprocessError):
        return None
    value = out.stdout.rsplit(": ", 1)[-1].strip() if out.returncode == 0 else ""
    return None if value in ("", "unspecified", "unset", "set") else value


def name_pattern(path: str) -> str:
    """What a question about PATH's language is asked for: its ending (`*.fs`), else its name."""
    base = os.path.basename(path)
    return f"*{base[base.rindex('.'):]}" if "." in base.lstrip(".") else base


def _comments(lexer, text: str) -> str:
    spans: list[list[int]] = []
    source = text if text.endswith("\n") else text + "\n"  # a line comment's rule may want its line break
    for start, token, value in lexer.get_tokens_unprocessed(source):
        if not value or not _is_comment(token) or source[start:start + len(value)] != value:
            continue
        end = min(start + len(value), len(text))
        if spans and spans[-1][1] == start:
            spans[-1][1] = end
        elif start < end:
            spans.append([start, end])
    out, at = [], 0
    for start, end in spans:
        out += [re.sub(r"[^\r\n]", " ", text[at:start]), _unmarked(text[start:end])]
        at = end
    out.append(re.sub(r"[^\r\n]", " ", text[at:]))
    return "".join(out)


def comments_of(text: str, path: str, language: str | None = None, attribute=ASK_GIT) -> CodeComments | None:
    """TEXT, the file PATH, with only its comments kept, as Pygments' lexer for its name
    reads them; None when Pygments has none (else for LANGUAGE, an editor's language
    id), or when it is prose. When several lexers claim the name, the file's
    `linguist-language` (ATTRIBUTE, else asked of git) picks one; else LANGUAGE, else
    Pygments' guess, and those that read the comments differently are undecided."""
    lexers = pygments_lexers()
    from pygments.util import ClassNotFound
    among = claimants(path)
    undecided: list[str] = []
    if len(among) > 1:
        attr = language_attribute(path) if attribute is ASK_GIT else attribute
        chosen = lexer_named(attr, among)
        if chosen is None:
            try:
                guess = lexers.get_lexer_for_filename(os.path.basename(path), code=text).__class__
            except ClassNotFound:
                guess = None
            chosen = lexer_named(language, among) or (guess if guess in among else among[0])
            read = {c.name: _comments(c(), text) for c in among}
            if len(set(read.values())) > 1:
                undecided = sorted(read, key=lambda n: (n != chosen.name, n.lower()))
            return CodeComments(read[chosen.name], chosen.name, undecided)
        lexer = chosen()
    elif among:
        lexer = among[0]()
    else:
        try:
            lexer = lexers.get_lexer_by_name(language) if language else None
        except ClassNotFound:
            lexer = None
    if lexer is None or lexer.name in PROSE_LEXERS:
        return None
    return CodeComments(_comments(lexer, text), lexer.name, undecided)


def comments_only(text: str, path: str, language: str | None = None) -> tuple[str, str] | None:
    """TEXT's comments and the lexer's name, as comments_of reads them."""
    found = comments_of(text, path, language)
    return (found.text, found.language) if found else None


def is_markdown(path: str) -> bool:
    return path.lower().endswith((".md", ".markdown"))


def reading(path: str, text: str, attribute=ASK_GIT) -> tuple[str, bool]:
    """What is read of TEXT, the file PATH: a code file's comments, with whether it is
    code, so its code names are read as words; Markdown and any other file whole.
    ATTRIBUTE is its `linguist-language`, when the caller has asked git already."""
    if not is_markdown(path):
        found = comments_of(text, path, attribute=attribute)
        if found is not None:
            return found.text, True
    return text, False


def comments_answer(text: str, path: str, language: str | None) -> dict:
    """What `places comments` says of a file: its comments and the lexer's name (null for
    a file that is not code), and, when the lexers that claim its name read it
    differently and no attribute chose, those lexers and the name pattern to ask about."""
    found = comments_of(text, path, language)
    out = {"language": found and found.language, "text": found and found.text}
    if found and found.undecided:
        out.update(undecided=found.undecided, pattern=name_pattern(path))
    return out



def set_language(root: str, pattern: str, name: str) -> str:
    """Save in the project's .gitattributes that files matching PATTERN are read as the
    lexer NAME names (`linguist-language`), replacing what it said before."""
    lexers = pygments_lexers()
    from pygments.lexers._mapping import LEXERS
    cls = lexer_named(name, [lexers.find_lexer_class(n) for _, n, _, _, _ in LEXERS.values()])
    if cls is None or cls.name in PROSE_LEXERS:
        raise Refused(f"no lexer of code is named '{name}'")
    value = cls.name.replace(" ", "-")
    path = os.path.join(root, ".gitattributes")
    lines = (read_text(path) or "").splitlines()
    line = f"{pattern} linguist-language={value}"
    for i, old in enumerate(lines):
        parts = old.split()
        if parts[:1] == [pattern] and any(p.startswith("linguist-language=") for p in parts[1:]):
            lines[i] = " ".join(p if not p.startswith("linguist-language=") else f"linguist-language={value}"
                                for p in parts)
            line = lines[i]
            break
    else:
        lines.append(line)
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    return f".gitattributes: {line}"


def comments_command(args: list[str], prog: str = "places") -> None:
    """`places comments`: each file's comments as JSON lines, or, with --serve, one
    answer per request line, for an editor's server. PROG names the command in what
    it says, for `terms comments`, which hands its work here."""
    if args == ["--serve"]:
        for stream in (sys.stdin, sys.stdout):
            stream.reconfigure(encoding="utf-8")
        for line in iter(sys.stdin.readline, ""):
            if not line.strip():
                continue
            try:
                req = json.loads(line)
                answer = {"id": req.get("id"), **comments_answer(req.get("text", ""), req.get("path", ""),
                                                                req.get("language"))}
            except Exception as exc:  # one bad request must not stop the server
                answer = {"id": req.get("id") if isinstance(req, dict) else None, "error": str(exc)}
            sys.stdout.write(json.dumps(answer, ensure_ascii=False) + "\n")
            sys.stdout.flush()
        return
    language, given = None, None
    while args[:1] in (["--language"], ["--text"]):
        if len(args) < 2 or (args[0] == "--text" and args[1] != "-"):
            sys.exit(f"{prog}: comments [--language ID] [--text -] PATH...")
        if args[0] == "--language":
            language = args[1]
        else:
            given = sys.stdin.read()
        args = args[2:]
    if not args or (given is not None and len(args) != 1):
        sys.exit(f"{prog}: comments [--language ID] PATH... | comments --text - [--language ID] PATH"
                 " | comments --serve")
    for path in args:
        if given is None:
            try:
                with open(path, encoding="utf-8") as f:
                    text = f.read()
            except (OSError, UnicodeDecodeError) as exc:
                print(f"{prog}: cannot read {path}: {getattr(exc, 'strerror', None) or exc}", file=sys.stderr)
                continue
        else:
            text = given
        print(json.dumps({"path": path, **comments_answer(text, path, language)}, ensure_ascii=False))


# --- the project's files ------------------------------------------------------------
#
# The index reads the project's Markdown files and its code files, those git lists,
# tracked or not ignored. Code that is not the project's own is what git says is not:
# ignored files and submodules, which git does not list, and files git attributes call
# vendored or generated, as GitHub's linguist reads them; no folder name is guessed at.

def git_files(root: str) -> list[str] | None:
    """The project's files, tracked or not ignored, as git lists them; None outside git."""
    try:
        out = subprocess.run(["git", "-C", root, "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
                             capture_output=True, text=True, timeout=30)
        if out.returncode == 0:
            return sorted({p for p in out.stdout.split("\0") if p})
    except (OSError, subprocess.SubprocessError):
        pass
    return None


LINGUIST = ("linguist-vendored", "linguist-generated", "linguist-language")


def git_attributes(root: str, paths: list[str]) -> dict[str, dict[str, str]]:
    """The `linguist-*` attributes git gives PATHS, those it says nothing of left out."""
    attrs: dict[str, dict[str, str]] = {}
    if paths:
        try:
            out = subprocess.run(["git", "-C", root, "check-attr", "-z", "--stdin", *LINGUIST],
                                 input="\0".join(paths) + "\0", capture_output=True, text=True, timeout=30)
            if out.returncode == 0:
                f = out.stdout.split("\0")
                for i in range(0, len(f) - 2, 3):
                    if f[i + 2] != "unspecified":
                        attrs.setdefault(f[i], {})[f[i + 1]] = f[i + 2]
        except (OSError, subprocess.SubprocessError):
            pass
    return attrs


def not_ours(attrs: dict[str, str]) -> bool:
    """Whether a file's ATTRS call it vendored or generated (`linguist-vendored`, `linguist-generated`)."""
    return any(attrs.get(a) in ("set", "true") for a in LINGUIST[:2])


def project_files(root: str) -> tuple[list[str], dict[str, dict[str, str]]]:
    """The project's Markdown files and its code files, tracked or not ignored, as git
    lists them, less code git attributes call not the project's own (not_ours), each
    with its attributes; outside git, every one below the project but in hidden
    folders and node_modules."""
    listed = git_files(root)
    if listed is None:
        listed = []
        for folder, dirs, files in os.walk(root):
            dirs[:] = [d for d in dirs if not d.startswith(".") and d != "node_modules"]
            listed += [os.path.relpath(os.path.join(folder, f), root).replace(os.sep, "/") for f in files]
        listed.sort()
    markdown = [p for p in listed if is_markdown(p)]
    code = [p for p in listed if not is_markdown(p) and is_code(p)]
    attrs = git_attributes(root, code)
    return markdown, {p: attrs.get(p, {}) for p in code if not not_ours(attrs.get(p, {}))}


def file_sha(path: str) -> str:
    try:
        with open(path, "rb") as f:
            return hashlib.sha1(f.read()).hexdigest()
    except OSError:
        return ""



# --- transcripts --------------------------------------------------------------------
#
# ADR 20261217-192308: the index also reads the project's transcripts, the user's
# messages and Claude's replies, never tool output, and what it finds stays local.
# ADR 20261218-170552: only the transcripts Claude Code still keeps.

TRANSCRIPTS_VERSION = 3  # how messages are read from a transcript; a change starts the sessions over

WHO = {"user": "you", "assistant": "Claude"}


class Said(NamedTuple):
    """A transcript entry the index reads."""
    who: str  # "user" or "assistant"
    text: str  # as the panel shows it
    numbered: bool  # one of the user's messages, which the panel numbers
    number: int | None  # the number it carries (`[M7]`, `[S1.M3]`), if any
    side: int | None = None  # the side discussion it opens or carries the number of


def indexed_message(item: Any) -> Said | None:
    """A transcript entry the index reads: the user's own message, numbered as the
    panel numbers it (by its `[M7]` or `[S1.M3]`, else the next number) unless it is a
    command, or Claude's text. A side discussion's first message is what the user
    typed, without the passage and the gist the panel sends before it. None for the
    rest: tool calls and their output, thinking, injected context and subagents'
    messages."""
    if not isinstance(item, dict) or item.get("isSidechain"):
        return None
    if item.get("type") == "assistant":
        message = item.get("message")
        content = message.get("content") if isinstance(message, dict) else None
        texts = [b.get("text") for b in content if isinstance(b, dict) and b.get("type") == "text"] \
            if isinstance(content, list) else []
        text = "\n\n".join(t for t in texts if isinstance(t, str) and t.strip())
        return Said("assistant", text, False, None) if text else None
    said = user_message(item)
    if said is None:
        return None
    raw = user_text(item) or ""
    if tag(raw, "command-name") is not None or tag(raw, "bash-input") is not None:
        return Said("user", said, False, None)
    if m := SIDE_NUMBER.match(raw):
        return Said("user", said, True, int(m.group(2)), int(m.group(1)))
    if m := SIDE_START.match(said):
        return Said("user", said[m.end():], True, None, int(m.group(1)))
    m = PANEL_NUMBER.match(raw)
    return Said("user", said, True, int(m.group(1)) if m else None)


def message_line(path: str, at: int, line: int) -> str:
    """Line LINE of the message whose transcript line starts at byte AT of PATH, as the
    index read it; "" when the transcript no longer has it."""
    try:
        with open(path, "rb") as f:
            f.seek(at)
            message = indexed_message(json.loads(f.readline()))
    except (OSError, ValueError):
        return ""
    lines = message.text.splitlines() if message else []
    return lines[line - 1] if 0 < line <= len(lines) else ""


def around(text: str, col: int, width: int = 100) -> str:
    """TEXT clipped to WIDTH characters around column COL, whitespace collapsed."""
    if len(text) > width:
        start = max(0, min(col - width // 3, len(text) - width))
        text = ("…" if start else "") + text[start:start + width] + ("…" if start + width < len(text) else "")
    return " ".join(text.split())


REMINDER = re.compile(r"<system-reminder>.*?</system-reminder>", re.S)


PANEL_NUMBER = re.compile(r"^\[M(\d+)\] ")  # the panel sends a message as "[M7] text"


SIDE_NUMBER = re.compile(r"^\[S(\d+)\.M(\d+)\] ")  # and one in side discussion S1 as "[S1.M3] text"


# A side discussion's first message: the main conversation's gist in a handoff, the
# passage the user selected, then what the user typed (src/core/side.ts, firstMessage).
SIDE_START = re.compile(r"(?:.*?\n---\n)?\[Side discussion S(\d+)\] The user selected this passage to discuss:\n\n"
                        r"(?:>[^\n]*\n)*\n", re.S)


def claude_dir() -> str:
    """Where Claude Code keeps its files: `CLAUDE_CONFIG_DIR`, else `~/.claude`."""
    return os.environ.get("CLAUDE_CONFIG_DIR") or os.path.join(os.path.expanduser("~"), ".claude")


def transcripts_dir(root: str) -> str:
    """The folder Claude Code keeps the transcripts of sessions started in ROOT in,
    named as Claude Code names it: ROOT's real path with every character but a letter
    or a digit as `-`."""
    return os.path.join(claude_dir(), "projects", re.sub(r"[^a-zA-Z0-9]", "-", os.path.realpath(root)))


def tag(text: str, name: str) -> str | None:
    m = re.search(rf"<{name}>(.*?)</{name}>", text, re.S)
    return m.group(1) if m else None


def user_text(item: dict) -> str | None:
    """The text of a user entry in a transcript, reminders taken out; None for a tool
    result, injected context or a compaction summary."""
    if item.get("type") != "user" or item.get("isMeta") or item.get("isCompactSummary"):
        return None
    message = item.get("message")
    content = message.get("content") if isinstance(message, dict) else None
    if isinstance(content, list):
        if any(b.get("type") == "tool_result" for b in content if isinstance(b, dict)):
            return None
        content = "\n".join(b["text"] for b in content
                            if isinstance(b, dict) and b.get("type") == "text" and isinstance(b.get("text"), str))
    if not isinstance(content, str):
        return None
    return REMINDER.sub("", content).strip()


def user_message(item: dict) -> str | None:
    """What the user wrote in a transcript entry, as the panel shows it: a slash command as
    typed; None for a tool result, injected context, a command's output or a status line."""
    text = user_text(item)
    if not text or text.startswith(("<task-notification>", "[Request interrupted", "<local-command-", "<bash-std")):
        return None
    name, shell = tag(text, "command-name"), tag(text, "bash-input")
    if shell is not None:
        return f"! {shell.strip()}"
    if name is not None:
        args = (tag(text, "command-args") or "").strip()
        return f"{name.strip()} {args}".strip()
    return SIDE_NUMBER.sub("", PANEL_NUMBER.sub("", text))



# --- providers ----------------------------------------------------------------------
#
# ADR 20261221-091336: a provider is a Python module named `places_provider_*` with
#   NAME, VERSION        its name in the index, and the version of its rules
#   reader(root, state)  a reader for the project ROOT, or None when it has nothing
#                        to find there; STATE is what the reader kept last time
# and the reader has
#   key                  the inputs its rules read across the project; a change
#                        rebuilds its part of the index
#   state                what it keeps in the index for itself
#   file_key(path)       inputs tied to one file; a change reads that file again
#   places(text, kind, path)
#                        the places in TEXT, a "markdown" file, the "comment"s of a
#                        code file, or a "message" in a conversation (PATH None), each
#                        [line, column, text matched, key, flags...]; lines from 1

PROVIDER_PREFIX = "places_provider_"


def provider_dirs() -> list[str]:
    """Where providers are looked for besides Python's own path: this folder, and the
    other tools' folders beside it (`tools/*/scripts` in the repository)."""
    return [HERE, *sorted(glob.glob(os.path.join(HERE, os.pardir, os.pardir, "*", "scripts")))]


def provider_modules() -> list[Any]:
    """Every provider module there is, by name."""
    for folder in provider_dirs():
        folder = os.path.realpath(folder)
        if os.path.isdir(folder) and folder not in sys.path:
            sys.path.append(folder)
    names = sorted({m.name for m in pkgutil.iter_modules() if m.name.startswith(PROVIDER_PREFIX)})
    return [importlib.import_module(n) for n in names]


class Provider(NamedTuple):
    name: str
    version: int
    reader: Any
    fresh: bool  # its part of the old index holds: same version and key


def open_providers(root: str, old: dict) -> list[Provider]:
    was = old.get("providers", {})
    out = []
    for module in provider_modules():
        prev = was.get(module.NAME, {})
        reader = module.reader(root, prev.get("state") or {})
        if reader is not None:
            fresh = prev.get("version") == module.VERSION and prev.get("key") == reader.key
            out.append(Provider(module.NAME, module.VERSION, reader, fresh))
    return out


# --- the index ----------------------------------------------------------------------

def index_path(root: str) -> str:
    return os.path.join(root, INDEX_FILE)


def read_file(root: str, path: str) -> tuple[str, str] | None:
    """The text of the file PATH and its hash; None for one that cannot be read as UTF-8."""
    try:
        with open(os.path.join(root, path), "rb") as f:
            raw = f.read()
        return raw.decode("utf-8"), hashlib.sha1(raw).hexdigest()
    except (OSError, UnicodeDecodeError):
        return None


def index_files(root: str, providers: list[Provider], old: dict) -> tuple[dict, int]:
    """The files' part of the index, brought up to date, and how many files were read."""
    was = old.get("files", {})
    files: dict[str, dict] = {}
    read = 0
    markdown, code_files = project_files(root)
    own = {git_line(INDEX_FILE)[1:], git_line(OLD_INDEX_FILE)[1:]}  # before git is told to leave them out
    for path in sorted(p for p in [*markdown, *code_files] if p not in own):
        full = os.path.join(root, path)
        try:
            st = os.stat(full)
        except OSError:
            continue
        if not stat.S_ISREG(st.st_mode) or st.st_size > MAX_SIZE:
            continue
        stamp = [st.st_size, st.st_mtime_ns]
        attr = code_files.get(path, {}).get("linguist-language")
        keys = {p.name: p.reader.file_key(path) for p in providers}
        cached = was.get(path)
        if cached and cached.get("language") != attr:
            cached = None
        held = {p.name: cached["places"][p.name] for p in providers
                if cached and p.fresh and cached.get("places", {}).get(p.name, {}).get("key") == keys[p.name]}
        if cached and len(held) == len(providers) and cached.get("stamp") == stamp:
            files[path] = {**cached, "places": held}
            continue
        got = read_file(root, path)
        if got is None:
            continue
        text, sha = got
        if cached and len(held) == len(providers) and cached.get("sha") == sha:
            files[path] = {**cached, "stamp": stamp, "places": held}
            continue
        if not cached or cached.get("sha") != sha:
            held = {}
        read += 1
        record: dict[str, Any] = {"stamp": stamp, "sha": sha, "places": {}}
        comments = None if is_markdown(path) else comments_of(text, path, attribute=attr)
        for p in providers:
            if p.name in held:
                record["places"][p.name] = held[p.name]
            elif is_markdown(path) or comments:
                hits = p.reader.places(comments.text if comments else text,
                                       "comment" if comments else "markdown", path)
                record["places"][p.name] = {"key": keys[p.name], "hits": hits}
            else:  # not code after all: Pygments read the text as prose
                record["places"][p.name] = {"key": keys[p.name], "hits": []}
        if attr:
            record["language"] = attr
        if comments and comments.undecided:
            record["guessed"] = comments.undecided  # the lexer read first, then the others
        files[path] = record
    return files, read


# ADR 20261218-170540: places only, never text.
# ADR 20261218-170553: a run reads only what a transcript added since the last one.
def index_transcript(path: str, providers: list[Provider], old: dict | None) -> tuple[dict, bool]:
    """A transcript's part of the index, and whether the file was read: OLD as it is
    when the file has not changed, else OLD with what the file added since, or the
    whole file when it is new or no longer begins as it did. A provider whose part no
    longer holds reads the whole file again, the others only what was added. A place
    is [message id, the number of the user's message it is in or follows (0 before
    the first), who wrote it, where the message's line starts in the file, then the
    provider's place: line, column, the text matched, its key and its flags]."""
    st = os.stat(path)
    stamp = [st.st_size, st.st_mtime_ns]
    kept = {p.name: old["places"][p.name] for p in providers
            if old and p.fresh and p.name in old.get("places", {})}
    if old and old.get("stamp") == stamp and len(kept) == len(providers):
        return {**old, "places": kept}, False
    with open(path, "rb") as f:
        head = hashlib.sha1(f.readline()).hexdigest()
        if old and old.get("head") == head and old.get("offset", 0) <= st.st_size:
            if len(kept) == len(providers):
                part = {**old, "places": {n: list(h) for n, h in kept.items()}}
                upto = part["offset"]  # every provider reads on from here
            else:  # the stale ones read it all again; the others from where they stopped
                part = {"head": head, "offset": 0, "number": 0, "time": "",
                        "places": {p.name: list(kept.get(p.name, [])) for p in providers}}
                upto = old["offset"]
        else:
            part = {"head": head, "offset": 0, "number": 0, "time": "", "places": {p.name: [] for p in providers}}
            upto = 0
        f.seek(part["offset"])
        data = f.read()
    end = data.rfind(b"\n") + 1  # a line still being written waits for the next run
    at = part["offset"]
    for line in data[:end].splitlines(keepends=True):
        start, at = at, at + len(line)
        try:
            item = json.loads(line)
        except ValueError:
            continue
        # ADR 20261218-170552: a fork's copy of its parent's history lists no places,
        # though it counts in the numbering; it keeps its own times too.
        copied = isinstance(item, dict) and bool(item.get("forkedFrom"))
        if isinstance(item, dict) and not copied and not part["time"] and isinstance(item.get("timestamp"), str):
            part["time"] = item["timestamp"]
        message = indexed_message(item)
        if message is None or not isinstance(item.get("uuid"), str):
            continue
        who, text = message.who, message.text
        n = numbered(part, message, copied)
        if copied:
            continue  # numbered on from, as the panel numbers it; its places are the parent's
        for p in providers:
            if start < upto and p.name in kept:
                continue  # already in its part
            for place in p.reader.places(text, "message", None):
                part["places"][p.name].append([item["uuid"], n, who, start, *place])
    part["offset"] += end
    part["stamp"] = stamp
    return part, True


def numbered(part: dict, message: Said, copied: bool) -> int:
    """The number of the user's message MESSAGE is or follows, as the panel numbers it,
    PART's count moved on: 0 before the first."""
    if message.side and not copied and not part.get("side"):
        # ADR 20261218-170604: a side discussion numbers its own messages, S1.M1 on.
        part["side"], part["number"] = message.side, 0
    if not message.numbered:
        return part["number"]
    n = message.number if message.number is not None else part["number"] + 1
    part["number"] = max(part["number"], n)
    return n


def message_label(side: int | None, n: int, who: str) -> str:
    """How a message is labelled: the number of the user's message it is or follows
    (`M2`, `S1.M2` in a side discussion), and who wrote it."""
    label = f"S{side}.M{n} " if side and n else f"S{side} " if side else f"M{n} " if n else ""
    return f"{label}({WHO.get(who, who)})"


def transcript_view(path: str) -> dict:
    """A transcript as one text, for an editor to show a place in a conversation in
    (ADR 20261221-084952): a block per message the index reads, each headed by its
    label (`## M7 (you)`) and holding its lines as the index read them, so a place's
    line and column land on it. MESSAGES gives each message's id and the line of the
    text its first line is on, from 0."""
    sid = os.path.basename(path)[:-len(".jsonl")]
    part = {"number": 0}
    out, messages = [f"# Session {sid[:8]}", ""], []
    with open(path, "rb") as f:
        for line in f:
            try:
                item = json.loads(line)
            except ValueError:
                continue
            message = indexed_message(item)
            if message is None or not isinstance(item.get("uuid"), str):
                continue
            n = numbered(part, message, bool(item.get("forkedFrom")))
            out += [f"## {message_label(part.get('side'), n, message.who)}", ""]
            messages.append([item["uuid"], len(out)])
            out += [*message.text.splitlines(), ""]
    return {"text": "\n".join(out), "messages": messages}


# ADR 20261218-170603: searching reads the transcripts as it searches, and keeps nothing.
def search_transcript(path: str, needle: str):
    """The messages of the transcript at PATH whose text holds NEEDLE, any case, in the
    order they were said, as the index reads and numbers them: the user's own messages
    and Claude's text, never tool calls. A fork's copy of its parent's history counts
    in the numbering but is not searched, as the index lists no places in it. Each is
    (message id, label, who, line, column, the line clipped around the match), for the
    first line of the message that matches, lines from 1."""
    needle = needle.casefold()
    part = {"number": 0}
    with open(path, "rb") as f:
        for raw in f:
            try:
                item = json.loads(raw)
            except ValueError:
                continue
            message = indexed_message(item)
            if message is None or not isinstance(item.get("uuid"), str):
                continue
            copied = bool(item.get("forkedFrom"))
            n = numbered(part, message, copied)
            if copied or needle not in message.text.casefold():
                continue
            for line, text in enumerate(message.text.splitlines(), 1):
                col = text.casefold().find(needle)
                if col >= 0:
                    # ADR 20261218-170554: its session, number, who wrote it, and its line.
                    yield (item["uuid"], message_label(part.get("side"), n, message.who), message.who,
                           line, col, around(text, col))
                    break


def search(root: str, needle: str):
    """Every message of ROOT's conversations whose text holds NEEDLE, as it is found,
    from the transcripts Claude Code keeps for ROOT, the one changed last first: a dict
    each, as `places search --json` prints it."""
    folder = transcripts_dir(root)
    try:
        names = [n for n in os.listdir(folder) if n.endswith(".jsonl")]
    except OSError:
        return
    dated = []
    for name in names:
        try:
            dated.append((os.stat(os.path.join(folder, name)).st_mtime, name))
        except OSError:
            continue
    for modified, name in sorted(dated, reverse=True):
        try:
            for uuid, label, who, line, col, text in search_transcript(os.path.join(folder, name), needle):
                yield {"session": name[:-len(".jsonl")], "message": uuid, "label": label, "who": who,
                       "line": line, "column": col, "text": text, "modified": int(modified * 1000)}
        except OSError:
            continue


def index_transcripts(root: str, providers: list[Provider], old: dict) -> tuple[dict, dict]:
    """The sessions' part of the index, brought up to date with the transcripts Claude
    Code keeps for ROOT, those it has deleted dropped; and what the run says of them."""
    # ADR 20261218-170552: only Claude Code's own transcripts, never the origin archive.
    folder = transcripts_dir(root)
    was = old.get("transcripts", {})
    same = was.get("version") == TRANSCRIPTS_VERSION and was.get("folder") == folder
    reuse = old.get("sessions", {}) if same else {}
    sessions: dict[str, dict] = {}
    read = 0
    try:
        names = sorted(n for n in os.listdir(folder) if n.endswith(".jsonl"))
    except OSError:
        names = []
    for name in names:
        sid = name[:-len(".jsonl")]
        try:
            part, fresh = index_transcript(os.path.join(folder, name), providers, reuse.get(sid))
        except OSError:
            continue
        sessions[sid] = part
        read += fresh
    return sessions, {"version": TRANSCRIPTS_VERSION, "folder": folder, "read": read}


def update(root: str) -> tuple[dict, int]:
    """The index brought up to date with the files and transcripts, saved, and how many
    files were read. The index `terms` kept before is removed."""
    old = read_json(index_path(root)) or {}
    if old.get("version") != VERSION:
        old = {}
    providers = open_providers(root, old)
    files, read = index_files(root, providers, old)
    sessions, transcripts = index_transcripts(root, providers, old)
    index = {"version": VERSION,
             "providers": {p.name: {"version": p.version, "key": p.reader.key, "state": p.reader.state}
                           for p in providers},
             "files": files, "transcripts": transcripts, "sessions": sessions}
    if read_json(index_path(root)) != index:
        write_json(index_path(root), index)
    git_exclude(root, git_line(INDEX_FILE), True)
    if os.path.exists(os.path.join(root, OLD_INDEX_FILE)):
        os.remove(os.path.join(root, OLD_INDEX_FILE))
        git_exclude(root, git_line(OLD_INDEX_FILE), False)
    return index, read


def file_places(index: dict, provider: str) -> list[tuple[str, list]]:
    """Every place PROVIDER recorded in the files, as (path, place)."""
    return [(path, hit) for path, f in index.get("files", {}).items()
            for hit in f.get("places", {}).get(provider, {}).get("hits", [])]


def talk_places(index: dict, provider: str) -> list[tuple[str, list]]:
    """Every place PROVIDER recorded in conversations, as (session, place), sessions
    oldest first (dated by their first line that is not a fork's copy), each place in
    the order it was said."""
    sessions = index.get("sessions", {})
    return [(sid, hit) for sid in sorted(sessions, key=lambda s: (sessions[s].get("time", ""), s))
            for hit in sessions[sid].get("places", {}).get(provider, [])]


def transcript_line(index: dict, sid: str, hit: list) -> str:
    """The line a place in a conversation is on, read back from the transcript and
    clipped around the place; "" once the transcript no longer has it."""
    folder = index.get("transcripts", {}).get("folder", "")
    return around(message_line(os.path.join(folder, sid + ".jsonl"), hit[3], hit[4]), hit[5])


def talk_label(index: dict, sid: str, hit: list) -> str:
    """Where a place in a conversation is: the session's first 8 characters, the number
    of the user's message (`M2`, `S1.M2` in a side discussion), and who wrote it."""
    # ADR 20261218-170554: session, number, who and the line, read back from the transcript.
    return f"{sid[:8]} {message_label(index.get('sessions', {}).get(sid, {}).get('side'), hit[1], hit[2])}"


def guessed_text(index: dict, prog: str = "places") -> str:
    """The names whose language the index had to guess, and how to settle each."""
    guesses: dict[str, tuple[list[str], int]] = {}
    for path, f in index["files"].items():
        if f.get("guessed"):
            pattern = name_pattern(path)
            among, n = guesses.get(pattern, (f["guessed"], 0))
            guesses[pattern] = (among, n + 1)
    lines = []
    for pattern, (among, n) in sorted(guesses.items()):
        lines.append(f"guessed {n} {pattern} file{'s' * (n != 1)} as {among[0]} ({' or '.join(among)}?): "
                     f"{prog} language '{pattern}' NAME saves the answer in .gitattributes")
    return "\n".join(lines)


def where_text(index: dict, key: str) -> str:
    """Every place any provider recorded for KEY, files first."""
    lines = []
    for provider in index.get("providers", {}):
        for path, hit in file_places(index, provider):
            if hit[3] == key:
                lines.append(f"{path}:{hit[0]}: {hit[2]} ({provider})")
    for provider in index.get("providers", {}):
        for sid, hit in talk_places(index, provider):
            if hit[7] == key:
                said = transcript_line(index, sid, hit)
                lines.append(f"{talk_label(index, sid, hit)}: {hit[6]} ({provider})" + (f": {said}" if said else ""))
    return "\n".join(lines) or f"nothing recorded for '{key}'"


# --- commands -----------------------------------------------------------------------

def main(argv: list[str]) -> None:
    args, start = list(argv), None
    while args[:1] == ["-d"]:
        if len(args) < 2 or not os.path.isdir(args[1]):
            sys.exit(f"places: -d needs a directory{': ' + args[1] if len(args) > 1 else ''}")
        start, args = args[1], args[2:]
    cmd, rest = (args[0], args[1:]) if args else ("-h", [])
    if cmd in ("-h", "--help", "help"):
        print(__doc__.strip())
        return
    if cmd == "comments":
        comments_command(rest)
        return
    root = project_root(start or os.getcwd())
    if cmd == "index":
        if rest:
            sys.exit("places: index takes no arguments")
        index, read = update(root)
        markdown = sum(is_markdown(p) for p in index["files"])
        line = f"{INDEX_FILE}: {markdown} Markdown and {len(index['files']) - markdown} code files ({read} read)"
        if index["sessions"]:
            line += f", {len(index['sessions'])} conversations ({index['transcripts']['read']} read)"
        print(line)
        for name in index["providers"]:
            print(f"{name}: {len(file_places(index, name))} places in files, "
                  f"{len(talk_places(index, name))} in conversations")
        if guessed_text(index):
            print(guessed_text(index))
        return
    if cmd == "where":
        if not rest:
            sys.exit("places: where needs a key, such as a word of the term list")
        index, _ = update(root)
        print(where_text(index, " ".join(rest)))
        return
    if cmd == "search":
        as_json = "--json" in rest
        needle = " ".join(a for a in rest if a != "--json").strip()
        if not needle:
            sys.exit("places: search needs the text to look for")
        found = False
        try:
            for hit in search(root, needle):
                found = True
                print(json.dumps(hit, ensure_ascii=False) if as_json
                      else f"{hit['session'][:8]} {hit['label']}: {hit['text']}", flush=True)
        except BrokenPipeError:  # the reader has what it wanted (`| head`, or the editor stopped it)
            os.dup2(os.open(os.devnull, os.O_WRONLY), sys.stdout.fileno())
            return
        if not found and not as_json:
            print(f"no message in this project's conversations holds '{needle}'")
        return
    if cmd == "view":
        if not rest:
            sys.exit("places: view needs a session id")
        folder = transcripts_dir(root)
        views = {}
        for sid in rest:
            try:
                views[sid] = transcript_view(os.path.join(folder, sid + ".jsonl"))
            except OSError:
                continue
        print(json.dumps(views, ensure_ascii=False))
        return
    if cmd == "language":
        if len(rest) < 2:
            sys.exit("places: language PATTERN NAME (as in .gitattributes: places language '*.fs' F#)")
        try:
            print(set_language(root, rest[0], " ".join(rest[1:])))
        except Refused as no:
            sys.exit(f"places: {no}")
        return
    sys.exit(f"places: unknown command '{cmd}' (places -h for usage)")
