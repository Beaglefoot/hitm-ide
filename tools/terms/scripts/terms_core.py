"""terms: one name for each idea, kept per project, with where every word was seen.

An entry is an idea that has been described with more than one word. It has a number
(T1, T2, ...), a status (open, settled or dismissed), the idea in a sentence, the
recommended term, and its words, each with the places it was seen. Settling an entry
picks its term; the entry's other words become retired variants, which `terms check`
and the Stop hook flag in prose. A dismissed entry stays on file, so its words are not
proposed again.

The list lives in the project in two files. .claude/terms.json holds what a team can
share: the entries keyed by their term (an open one by its recommendation), with no
T numbers and no sightings. It is excluded from git in that clone (.git/info/exclude)
until `terms share`; once committed, every clone keeps it shared. .claude/terms.local.json
is always excluded: the T numbers this clone uses and the sightings. The project is
the main checkout of the git repository containing the current directory
(subdirectories and worktrees share it); outside git it is the directory itself.

A sighting records where a word was seen: "path:line" (relative to the project when the
file is inside it), "conversation" (the user or a document quoted in the chat) or
"reply" (Claude used a retired word), with the date and the Claude session.

A word matches whole words, ignoring case, with any run of spaces between its parts;
a * at the end of a part matches any ending, for inflected languages ("набор* фич*").
The index and `where` also count a word's inflections, found by stem with the same
English and Russian stemmers as the editor's terms server (`hover cards` for `hover
card`); check and the Stop hook match words exactly.

A code file is read in its comments only, as Pygments (bundled in vendor/) finds
them, and a code name in a comment (`hoverCard`, `HOVER_CARD`) as the words it is
made of.

A word can be marked "not this idea here" at one place in a project file, when it means
something else there. The mark is a person's judgment, so it is kept in terms.json with
its entry and shared with it: the file, the word and the words around it on its line
(up to four on each side). It holds while those words stay; when the sentence is
rewritten, the word counts again. A marked place is left out of check, the index and
where; the Stop hook reads replies, which are not files, so marks do not apply there.

usage: terms [-d DIR] [COMMAND]
  terms                     list open entries, then settled ones
  terms N                   show entry N (N or TN) with every sighting
  terms N TERM...           settle N: TERM is the term, its other words are retired;
                            warns when a retired word is a single word, which the
                            check would flag wherever it appears in prose
  terms n [TERM...]         show the oldest open entry; with TERM, settle it and show
                            the next
  terms propose IDEA... -w WORD... [@ WHERE...] [-w ...] [-r REC...]
                            add an open entry; a word without @ was seen in the
                            conversation
  terms alias N|TERM -w WORD... [@ WHERE...]
                            add words to an entry
  terms unalias N|TERM -w WORD...
                            remove words from an entry, with their sightings; not
                            a settled term, and not the entry's last word
  terms seen WORD... [@ WHERE...]
                            record a sighting of a known word
  terms show N|TERM...      show an entry by number or by term
  terms rec N TEXT...       set the recommendation
  terms edit N TEXT...      rewrite the idea
  terms rm N                dismiss N; it stays on file and its number is never reused
  terms rm N @ PATH:LINE[:COL] [-w TEXT...] [--text -]
                            not this idea here: N's word at that place in a project
                            file means something else; COL (from 1, in characters)
                            picks one when the line has several; -w marks TEXT there
                            instead, a near match of N's words (an inflection or a
                            typo an editor hinted); --text - reads the file's text
                            from stdin instead of disk, as an editor holds it with
                            unsaved edits
  terms rename N TERM...    make TERM the term of settled N; the old term becomes a
                            retired word. Ideas and the words around not-here marks
                            are written with TERM, and the glossary sync expects the
                            glossary renamed too. The files are the editor's to
                            rewrite (its Rename on the term), before this runs
  terms reopen N            mark N open again (a settled term becomes the rec)
  terms reopen N @ PATH[:LINE[:COL]] [--text -]
                            take back "not this idea here" at that place, or every
                            one of N's in PATH (also those whose words have changed);
                            --text - reads the file's text from stdin, as for rm
  terms check [-n] FILE...|-
                            list retired words in prose (code, inline code and > quotes
                            are skipped) as path:line; a code file is read in its
                            comments, its code names as their words (`popUp`);
                            records sightings unless -n; exits 1 when it finds any
  terms index               bring the index up to date: where the words of every entry
                            that is not dismissed appear in the project's Markdown
                            and in its code files' comments (tracked or not ignored,
                            less what git attributes call vendored or generated),
                            read as check reads them, and in the transcripts Claude
                            Code keeps for the project (the user's messages and
                            Claude's text, never tool output); only changed files,
                            and what a transcript added, are read again. Once a
                            glossary sync has run, it runs again when the glossary
                            or the list changed
  terms where N|TERM|WORD   every place the words of that entry appear, as path:line,
                            then as session M7 (S1.M2 in a side discussion) and who
                            wrote it, with the line it is in,
                            from the index (brought up to date first)
  terms comments [--language ID] PATH... | --text - [--language ID] PATH | --serve
                            a code file's comments, as Pygments' lexer for its name
                            finds them (else the one LANGUAGE names): one JSON line
                            {"path", "language", "text"} a file, TEXT the file with
                            everything but its comments blanked, at their places;
                            null for a file that is not code. --serve answers one
                            JSON request {"id", "path", "text", "language"} a line,
                            for an editor's server
                            When several lexers claim a name (`.fs`: F# or Forth),
                            the file's linguist-language attribute picks one, else
                            LANGUAGE, else Pygments' guess; when no attribute chose
                            and they read the comments differently, the answer
                            lists them as "undecided", with the "pattern" to ask
  terms language PATTERN NAME
                            save in .gitattributes that files matching PATTERN are
                            read as the lexer NAME names: `terms language '*.fs' F#`
                            writes `*.fs linguist-language=F#`, replacing what the
                            line said before; terms index lists the names it guessed
  terms count               print the number of open entries
  terms path                print the list file
  terms share               stop excluding the list file from git, so it can be
                            committed and shared
  terms glossary analyze [PATH] [--settings FILE|-] [--yes]
                            learn how the team's glossary (PATH, else the settings'
                            path, GLOSSARY.md by default) is written: claude -p writes
                            settings that read it, tried until they read the file and
                            write it back unchanged; shown, then saved once confirmed
                            (--yes saves without asking). --settings takes them from
                            a file or stdin instead, which is how a Claude Code
                            session passes the ones it wrote. Adopting a glossary
                            has CLAUDE.md import it, as the sync that creates one does
  terms glossary sync [--take terms|glossary [TERM...]]
                            bring terms.json and GLOSSARY.md in step, both ways: a side
                            that changed since the last sync wins; a term changed on
                            both, or never synced and different, is a conflict, asked
                            in a terminal, else listed (exit 1) until --take settles it.
                            The sync that creates the glossary has the project's
                            CLAUDE.md import it (made if the project has none, left
                            alone if it or .claude/CLAUDE.md imports it already) and
                            points an existing AGENTS.md at it; later syncs leave both
  terms scan | sync         list, then remind that /terms scan and /terms sync inside
                            Claude Code file the entries
  terms statusline [CMD...] read Claude Code's status-line JSON on stdin and print
                            "terms:N"; with CMD, run it on the same JSON and append
                            "terms:N" to the first line it prints
  terms hook session-start|stop
                            the plugin's hooks (payload on stdin)
  terms -d DIR ...          use the project containing DIR instead of $PWD
  terms --stdin             read the arguments from stdin, split on whitespace, so
                            the text skips the shell (how /terms passes them); errors
                            print and it exits 0, so /terms relays them
Free text needs no quotes: `terms 3 feature view` settles T3 as "feature view".
"""
from __future__ import annotations

import contextlib
import functools
import glob
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
import unicodedata
from typing import Any, NamedTuple

# `places` keeps the index and reads code comments and transcripts: beside this file
# when the tools are bundled, in tools/places/ in the repository, else installed.
HERE = os.path.dirname(os.path.realpath(__file__))
for _folder in (HERE, os.path.join(HERE, os.pardir, os.pardir, "places", "scripts")):
    if os.path.isdir(_folder) and os.path.realpath(_folder) not in sys.path:
        sys.path.insert(0, os.path.realpath(_folder))

import places_core  # noqa: E402
from places_core import (  # noqa: E402
    INDEX_FILE,
    Refused,
    claude_dir,
    comments_command,
    file_sha,
    is_markdown,
    reading,
    set_language,
    user_message,
)

SESSION_ENV = "CLAUDE_CODE_SESSION_ID"
FILE = os.path.join(".claude", "terms.json")
LOCAL_FILE = os.path.join(".claude", "terms.local.json")
TERMS_FILE = os.path.basename(FILE)  # how glossary sync names the list's side
VERSION = 2
FLAGS = {"-w": "word", "--word": "word", "-r": "rec", "--rec": "rec", "@": "where"}
CONVERSATION, REPLY = "conversation", "reply"
YELLOW, DIM, RESET = "\033[33m", "\033[2m", "\033[0m"
EMPTY = "no entries yet: terms propose IDEA... -w WORD... -w WORD... -r REC..."
SCAN_HINT = ("scan and sync run inside Claude Code: /terms scan PATH... reads documents "
             "and /terms sync reads the conversation, then file entries")
TAIL_WAIT_TRIES = 10
TAIL_WAIT_SECONDS = 0.1
FENCE_OPEN = re.compile(r"^[ \t]{0,3}(`{3,}|~{3,})")
INLINE_CODE = re.compile(r"(`+)(.+?)\1")
QUOTE = re.compile(r"^[ \t]{0,3}>")

NEAR_WORDS = 4  # words kept on each side of a place marked "not this idea here"
WORD_RUN = re.compile(r"\w+")
PLACE = re.compile(r"^(.+?)(?::(\d+))?(?::(\d+))?$")

Entry = dict[str, Any]  # id, status, idea, rec, term, words {word: [{where, date, session}]}, created, settled,
#                         not_here [{path, word, near}], origin {session, message, gist}
Terms = dict[str, Any]  # {"next_id": int, "entries": [...], "other": {other keys of terms.json}}
FIELDS = ("status", "idea", "rec", "term", "created", "settled")  # stored in terms.json when not empty


class Hit(NamedTuple):
    """A word of an entry found in prose."""
    line: int
    col: int  # where it starts in the line, in characters
    matched: str  # the text as written
    word: str  # the entry's word it matched
    entry: Entry
    inflected: bool = False  # an inflection of WORD (`hover cards`), found by stem
    name: tuple[int, int, str] | None = None  # in a code name in a comment: where it starts and ends, and the name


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
    and worktrees share one list; START itself outside git."""
    common = rev_parse(start, "--path-format=absolute", "--git-common-dir")
    if common and os.path.basename(common) == ".git":
        return os.path.dirname(common)
    return rev_parse(start, "--show-toplevel") or os.path.realpath(start)


def terms_path(root: str) -> str:
    return os.path.join(root, FILE)


def local_path(root: str) -> str:
    return os.path.join(root, LOCAL_FILE)


def unique_keys(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    """A JSON object that refuses a repeated key, as a careless merge can leave."""
    obj: dict[str, Any] = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError(f"'{key}' appears twice (left by a merge?); keep one")
        obj[key] = value
    return obj


def read_json(path: str) -> Any:
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f, object_pairs_hook=unique_keys)
    except FileNotFoundError:
        return None
    except ValueError as exc:
        sys.exit(f"terms: cannot read {path}: {exc}")


def name(e: Entry) -> str:
    """What identifies E in the shared file: its term, else its recommendation, else
    its first word. T numbers stay local."""
    return e["term"] or e["rec"] or next(iter(e["words"]), "")


def load(root: str) -> Terms:
    """The list as one structure: the shared entries, numbered and with their
    sightings from the local file. Entries new to this clone (from a teammate, or
    from before numbers were local) get the next numbers, oldest first."""
    shared = read_json(terms_path(root)) or {}
    local = read_json(local_path(root)) or {}
    if isinstance(shared.get("entries"), list):  # version 1: one untracked file
        return {"next_id": shared.get("next_id", 1), "entries": shared["entries"],
                "other": {}, "changed": True, "base": None}
    ids: dict[str, int] = local.get("ids", {})
    sightings: dict[str, list] = local.get("sightings", {})
    other = {k: v for k, v in shared.items() if k not in ("version", "entries")}
    data: Terms = {"next_id": local.get("next_id", 1), "entries": [], "other": other, "changed": False,
                   "base": local.get("glossary_base")}
    for key, stored in (shared.get("entries") or {}).items():
        e = {field: stored.get(field, "") for field in FIELDS}
        e["status"] = e["status"] or "open"
        e["words"] = {w: list(sightings.get(w, [])) for w in stored.get("words", [])}
        e["not_here"] = [{k: str(d.get(k, "")) for k in ("path", "word", "near")}
                         for d in stored.get("not_here") or [] if isinstance(d, dict)]
        origin = stored.get("origin")
        if isinstance(origin, dict) and origin.get("session"):
            e["origin"] = {k: str(origin[k]) for k in ("session", "message", "gist") if origin.get(k)}
        e["id"] = ids.get(key)
        data["entries"].append(e)
    for e in sorted((e for e in data["entries"] if e["id"] is None),
                    key=lambda e: (e["created"], name(e).lower())):
        e["id"], data["next_id"] = data["next_id"], data["next_id"] + 1
        data["changed"] = True
    data["entries"].sort(key=lambda e: e["id"])
    return data


def git_exclude(root: str, line: str, keep: bool) -> None:
    """Add LINE to this clone's .git/info/exclude, or with KEEP false take it out."""
    common = rev_parse(root, "--path-format=absolute", "--git-common-dir")
    if not common:
        return
    exclude = os.path.join(common, "info", "exclude")
    text = ""
    if os.path.exists(exclude):
        with open(exclude, encoding="utf-8") as f:
            text = f.read()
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


def write_json(path: str, obj: Any) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + ".tmp", "w", encoding="utf-8") as f:
        json.dump(obj, f, indent=2, ensure_ascii=False)
        f.write("\n")
    os.replace(path + ".tmp", path)


def save(root: str, data: Terms) -> None:
    """Write the shared file (entries keyed by name, sorted, so merges stay small)
    and the local one. A new shared file is excluded from git until `terms share`."""
    entries: dict[str, dict] = {}
    ids: dict[str, int] = {}
    rank = {"settled": 0, "open": 1, "dismissed": 2}  # a settled term keeps its plain name
    for e in sorted(data["entries"], key=lambda e: (rank.get(e["status"], 1), e["id"])):
        key, n = name(e) or f"entry {e['id']}", 2
        while key.lower() in (k.lower() for k in entries):
            key, n = f"{name(e)} ({n})", n + 1
        stored = {field: e[field] for field in FIELDS if e.get(field)}
        stored["words"] = list(e["words"])
        # ADR 20261217-192319: the origin is kept in the shared entry.
        if e.get("origin"):
            stored["origin"] = e["origin"]
        if not_here(e):
            stored["not_here"] = sorted(not_here(e), key=lambda d: (d["path"], d["near"].lower(), d["word"]))
        entries[key] = stored
        ids[key] = e["id"]
    shared: dict[str, Any] = {"version": VERSION, **data.get("other", {})}
    shared["entries"] = dict(sorted(entries.items(), key=lambda kv: kv[0].lower()))
    sightings = {w: s for e in data["entries"] for w, s in e["words"].items() if s}
    new = not os.path.exists(terms_path(root))
    write_json(terms_path(root), shared)
    own = {"next_id": data["next_id"], "ids": ids, "sightings": sightings}
    if data.get("base") is not None:
        own["glossary_base"] = data["base"]
    write_json(local_path(root), own)
    git_exclude(root, git_line(LOCAL_FILE), True)
    if new:
        git_exclude(root, git_line(FILE), True)
    data["changed"] = False


def tracked(root: str, path: str) -> bool:
    try:
        out = subprocess.run(["git", "-C", root, "ls-files", "--error-unmatch", path],
                             capture_output=True, text=True, timeout=5)
    except (OSError, subprocess.SubprocessError):
        return False
    return out.returncode == 0


def share(root: str, data: Terms) -> str:
    if not os.path.exists(terms_path(root)):
        save(root, data)
    if tracked(root, FILE):
        return f"{FILE} is already in git"
    git_exclude(root, git_line(FILE), False)
    return f"{FILE} is no longer excluded from git: commit it to share the term list"


def now() -> str:
    return time.strftime("%Y-%m-%d %H:%M")


# --- entries ------------------------------------------------------------------------

def number(token: str) -> int | None:
    """The entry number an argument names (3 or T3), or None."""
    token = token[1:] if token[:1] in ("T", "t") else token
    return int(token) if token.isdigit() else None


def entry(data: Terms, n: int) -> Entry:
    """The entry numbered N; exits with an error when there is none."""
    for e in data["entries"]:
        if e["id"] == n:
            return e
    sys.exit(f"terms: no entry T{n}")


def by_term(data: Terms, term: str) -> Entry | None:
    return next((e for e in data["entries"] if e["status"] == "settled"
                 and e["term"].lower() == term.lower()), None)


def resolve(data: Terms, ref: str) -> Entry:
    """The entry REF names: a number (3, T3) or a settled term."""
    n = number(ref)
    if n is not None:
        return entry(data, n)
    found = by_term(data, ref)
    if found is None:
        sys.exit(f"terms: no settled term '{ref}'")
    return found


def known_word(data: Terms, text: str) -> tuple[Entry, str] | None:
    """The entry and stored word TEXT is: the same word ignoring case, or a form a
    wildcard word matches ("набора фич" for "набор* фич*")."""
    for e in data["entries"]:
        for w in e["words"]:
            if w.lower() == text.lower() or pattern(w).fullmatch(text):
                return e, w
    return None


def next_open(data: Terms) -> Entry | None:
    return next((e for e in data["entries"] if e["status"] == "open"), None)


def retired_words(e: Entry) -> list[str]:
    return [w for w in e["words"] if e["status"] == "settled" and w.lower() != e["term"].lower()]


def parse_words(tokens: list[str]) -> tuple[str, list[tuple[str, list[str]]], str]:
    """TEXT... -w WORD... [@ WHERE...] ... [-r REC...] -> (text, [(word, wheres)], rec).
    Words before the first flag are the text; each token after @ is one place."""
    text: list[str] = []
    rec: list[str] = []
    words: list[tuple[list[str], list[str]]] = []
    field = "text"
    for tok in tokens:
        flag = FLAGS.get(tok)
        if flag == "word":
            words.append(([], []))
        if flag == "where" and field not in ("word", "where"):
            sys.exit("terms: @ WHERE follows a word: -w WORD... @ WHERE...")
        if flag:
            field = flag
        elif field == "text":
            text.append(tok)
        elif field == "rec":
            rec.append(tok)
        else:
            words[-1][0 if field == "word" else 1].append(tok)
    parsed = [(" ".join(w), wheres) for w, wheres in words]
    if any(not w for w, _ in parsed):
        sys.exit("terms: -w needs a word")
    return " ".join(text), parsed, " ".join(rec)


def stored_place(root: str, where: str) -> str:
    """WHERE as stored: a path inside the project is made relative to it."""
    if where in (CONVERSATION, REPLY):
        return where
    path, sep, line = where.rpartition(":")
    if not (sep and line.isdigit()):
        path, sep, line = where, "", ""
    full, root = os.path.realpath(os.path.expanduser(path)), os.path.realpath(root)
    if os.path.exists(full):
        path = os.path.relpath(full, root) if full.startswith(root + os.sep) else full
    return path + sep + line


def add_sighting(e: Entry, word: str, where: str, session: str) -> None:
    """Add a sighting of WORD in E. A file place is kept once (its date refreshed);
    the conversation and replies once per session."""
    sightings = e["words"].setdefault(word, [])
    in_chat = where in (CONVERSATION, REPLY)
    for s in sightings:
        if s["where"] == where and (not in_chat or s["session"] == session):
            s["date"], s["session"] = time.strftime("%Y-%m-%d"), session
            return
    sightings.append({"where": where, "date": time.strftime("%Y-%m-%d"), "session": session})


def add_words(root: str, data: Terms, e: Entry, words: list[tuple[str, list[str]]]) -> None:
    session = os.environ.get(SESSION_ENV, "")
    for word, wheres in words:
        found = known_word(data, word)
        if found and found[0] is not e:
            sys.exit(f"terms: '{word}' is already a word of T{found[0]['id']} ({found[0]['status']})")
        e["words"].setdefault(word, [])
        for where in wheres or [CONVERSATION]:
            add_sighting(e, word, stored_place(root, where), session)


def settle(data: Terms, e: Entry, term: str) -> None:
    taken = by_term(data, term)
    if taken is not None and taken is not e:
        sys.exit(f"terms: '{term}' is already the term of T{taken['id']}: terms alias {taken['id']} -w ...")
    found = known_word(data, term)
    if found and found[0] is not e:
        sys.exit(f"terms: '{term}' is a word of T{found[0]['id']} ({found[0]['status']})")
    word = next((w for w in e["words"] if w.lower() == term.lower()), term)
    e["words"].setdefault(word, [])
    e.update(status="settled", term=word, settled=now())


LAST_LATIN_WORD = re.compile(r"([A-Za-zÀ-ɏ]+)$")


def looks_plural(text: str) -> bool:
    """Whether TEXT's last word reads as an English plural, as the editor decides it."""
    m = LAST_LATIN_WORD.search(text)
    last = m.group(1).lower() if m else ""
    return len(last) > 2 and last.endswith("s") and not re.search(r"(ss|us|is)$", last)


def pluralize(phrase: str) -> str:
    """PHRASE with its last word in the English plural: `hover cards`, `boxes`, `entries`."""
    m = LAST_LATIN_WORD.search(phrase)
    if not m:
        return phrase
    word, lower = m.group(1), m.group(1).lower()
    more = word + "es" if re.search(r"(s|x|z|ch|sh)$", lower) else \
        word[:-1] + "ies" if re.search(r"[^aeiou]y$", lower) else word + "s"
    return phrase[:m.start()] + more


def renamed_word(matched: str, term: str, new: str) -> str:
    """What a rename writes for MATCHED, a place of TERM, when TERM becomes NEW: in
    capitals when MATCHED is and TERM is not, with a capital first when MATCHED has
    one and neither TERM nor NEW does, and plural when MATCHED reads as a plural and TERM does not.
    The editor's rename writes the same (renamedWord in its src/core/termRename.ts)."""
    word = pluralize(new) if looks_plural(matched) and not looks_plural(term) else new
    if matched == matched.upper() != matched.lower() and term != term.upper():
        return word.upper()
    if matched[:1] != matched[:1].lower() and term[:1] == term[:1].lower() and word[:1] == word[:1].lower():
        return word[:1].upper() + word[1:]
    return word


def takes_an(text: str) -> bool:
    """Whether TEXT takes `an` rather than `a`: by its first letter, but by sound where
    English spelling says otherwise (`an hour`, `a user`, `a one`, `a European`), a
    word in capitals read by its letters' names (`an MCP`, `a URL`). The editor's
    rename decides the same (takesAn in its src/core/termRename.ts)."""
    m = re.search(r"[^\W_]+", text)
    word = m.group(0) if m else ""
    if not word:
        return False
    if word[0].isdigit():
        return word.startswith("8") or word in ("11", "18")
    if word == word.upper() != word.lower():
        return word[0] in "AEFHILMNORSX"
    w = word.lower()
    if re.match(r"(hour|honest|honou?r|heir)", w):
        return True
    if re.match(r"(one|once)(?![^\W\d_])", w) or re.match(r"(eu|ewe)", w):
        return False
    if re.match(r"uni(?![mn])", w) or re.match(r"u(?!n|p)[b-df-hj-np-tv-z][aeiouy]", w):
        return False
    return bool(re.match(r"[aeiou]", w))


ARTICLE_END = re.compile(r"(?:^|[^\w`'’\-/.])(an?)([ \t]+)$", re.IGNORECASE)


def with_article(before: str, matched: str, new: str) -> str:
    """BEFORE, the text before a place of a term written MATCHED, with an `a` or `an`
    just before it made to suit NEW, in its case (`A HOVER CARD` gives `AN`)."""
    m = ARTICLE_END.search(before)
    if not m:
        return before
    old, an = m.group(1), takes_an(new)
    if (len(old) == 2) == an:
        return before
    capitals = old == "AN" if len(old) == 2 else old == "A" and matched == matched.upper() != matched.lower()
    article = ("AN" if an else "A") if capitals else ("An" if an else "A") if old[0] == "A" else ("an" if an else "a")
    return before[:m.start(1)] + article + before[m.end(1):]


def rename_in(text: str, term: str, new: str) -> str:
    """TEXT with each place of TERM in its prose, inflections too, written as NEW,
    and the article just before a place of it written to suit NEW (`a hover card`
    becomes `an info card`), as the editor's rename writes the files."""
    probe: Entry = {"id": 0, "status": "open", "term": "", "rec": "", "words": {term: []}}
    hits = find_words([probe], text, inflections=True)
    if not hits:
        return text
    lines = text.splitlines(keepends=True)
    for h in sorted(hits, key=lambda h: (h.line, h.col), reverse=True):
        line = lines[h.line - 1]
        before = line[:h.col]
        plain = " ".join(h.matched.split()).lower() == term.lower()
        if plain and not looks_plural(h.matched):
            before = with_article(before, h.matched, new)
        lines[h.line - 1] = before + renamed_word(h.matched, term, new) + line[h.col + len(h.matched):]
    return "".join(lines)


def rename(data: Terms, e: Entry, new: str) -> str:
    """Make NEW the term of settled E. The old term stays a retired word, so a place
    the editor's rename did not reach is flagged. Each entry's idea and the words
    around each not-here mark are written with NEW, as the rename writes the files,
    and the glossary sync's base moves to NEW, so the next sync sees the glossary
    renamed too and only adds the old term to its retired words."""
    if e["status"] != "settled":
        sys.exit(f"terms: T{e['id']} is {e['status']}: terms {e['id']} TERM settles it")
    new = " ".join(new.split())
    old = e["term"]
    if not new:
        sys.exit("terms: rename needs the new term")
    if new == old:
        sys.exit(f"terms: '{old}' is already the term of T{e['id']}")
    found = known_word(data, new)
    if found and found[0] is not e:
        sys.exit(f"terms: '{new}' is a word of T{found[0]['id']} ({found[0]['status']})")
    words = {}
    for w, seen in e["words"].items():
        if w.lower() == new.lower() and w.lower() != old.lower():
            continue  # a retired word of its own becomes the term, as NEW spells it
        words[w] = seen
    if new.lower() == old.lower():  # only its case changes
        words = {new if w == old else w: seen for w, seen in words.items()}
    else:
        own = next((s for w, s in e["words"].items() if w.lower() == new.lower()), [])
        words[new] = own
    e["words"] = words
    for other in data["entries"]:
        other["idea"] = rename_in(other["idea"], old, new)
        for d in not_here(other):
            if d["word"].lower() != old.lower():
                d["near"] = rename_in(d["near"], old, new)
    base = data.get("base")
    if base and old.lower() in base:
        held = base.pop(old.lower())
        held["term"] = new
        if "idea" in held:
            held["idea"] = rename_in(held["idea"], old, new)
        base[new.lower()] = held
    e.update(term=new, rec=new)
    return old


def remove_words(e: Entry, words: list[str]) -> None:
    """Remove WORDS from E, with their sightings: every stored spelling that differs
    only in case (`sync` and `Sync`). Not a form a wildcard takes: `набора` does not
    remove `набор*`."""
    asked = {word.lower() for word in words}
    stored = [w for w in e["words"] if w.lower() in asked]
    for word in words:
        if not any(w.lower() == word.lower() for w in stored):
            sys.exit(f"terms: '{word}' is not a word of T{e['id']}: {', '.join(e['words'])}")
    if e["status"] == "settled" and e["term"] in stored:
        sys.exit(f"terms: '{e['term']}' is the term of T{e['id']}: terms reopen {e['id']} first")
    if len(stored) == len(e["words"]):
        sys.exit(f"terms: T{e['id']} would have no words left: terms rm {e['id']} dismisses it")
    for w in stored:
        del e["words"][w]
    e["not_here"] = [d for d in not_here(e) if d["word"] not in stored]


# --- matching -----------------------------------------------------------------------

def pattern(word: str) -> re.Pattern:
    """WORD as a regex: whole words, any spaces between parts, a part ending in * takes any ending."""
    parts = []
    for part in word.split():
        parts.append(re.escape(part[:-1]) + r"\w*" if part.endswith("*") else re.escape(part))
    return re.compile(r"(?<!\w)" + r"\s+".join(parts) + r"(?!\w)", re.I)


def prose(text: str) -> list[str]:
    """TEXT's lines with code fences, inline code and > quotes blanked out, so only
    prose is checked and line numbers still hold."""
    lines, fence = [], ""
    for line in text.splitlines():
        m = FENCE_OPEN.match(line)
        if fence:
            if m and m.group(1)[0] == fence[0] and len(m.group(1)) >= len(fence) \
                    and not line.strip()[len(m.group(1)):].strip():
                fence = ""
            lines.append("")
        elif m:
            fence = m.group(1)
            lines.append("")
        elif QUOTE.match(line):
            lines.append("")
        else:
            lines.append(INLINE_CODE.sub(lambda c: " " * len(c.group(0)), line))
    return lines


# --- stemming -----------------------------------------------------------------------
#
# The stemmers of the editor's terms server (`@orama/stemmers` 3.1): Porter for
# English, as Orama writes it, and Snowball for Russian, so an inflection the editor
# gives its word's card is one that the index and `where` count. stems.json beside the
# tests holds words and the stems Orama gives them; the extension's tests check Orama
# against the same file.

_C = "[^aeiou][^aeiouy]*"  # a run of consonants
_v = "[aeiouy]"
_V = _v + "[aeiou]*"  # a run of vowels
_MGR0 = re.compile("^(" + _C + ")?" + _V + _C)  # measure above 0
_MEQ1 = re.compile("^(" + _C + ")?" + _V + _C + "(" + _V + ")?$")  # measure 1
_MGR1 = re.compile("^(" + _C + ")?" + _V + _C + _V + _C)  # measure above 1
_S_V = re.compile("^(" + _C + ")?" + _v)  # a vowel in the stem
_CVC = re.compile("^" + _C + _v + "[^aeiouwxy]$")
_STEP2 = {"ational": "ate", "tional": "tion", "enci": "ence", "anci": "ance", "izer": "ize", "bli": "ble",
          "alli": "al", "entli": "ent", "eli": "e", "ousli": "ous", "ization": "ize", "ation": "ate",
          "ator": "ate", "alism": "al", "iveness": "ive", "fulness": "ful", "ousness": "ous", "aliti": "al",
          "iviti": "ive", "biliti": "ble", "logi": "log"}
_STEP3 = {"icate": "ic", "ative": "", "alize": "al", "iciti": "ic", "ical": "ic", "ful": "", "ness": ""}
_STEP2_RE = re.compile("^(.+?)(" + "|".join(_STEP2) + ")$")
_STEP3_RE = re.compile("^(.+?)(" + "|".join(_STEP3) + ")$")
_STEP4_RE = re.compile("^(.+?)(al|ance|ence|er|ic|able|ible|ant|ement|ment|ent|ou|ism|ate|iti|ous|ive|ize)$")


def stem_english(w: str) -> str:
    """W's Porter stem, step for step as Orama's code takes it, quirks included."""
    if len(w) < 3:
        return w
    first = w[0]
    if first == "y":
        w = "Y" + w[1:]
    # Step by step as Orama's port is written, so the two stay easy to compare.
    if m := re.search(r"^(.+?)(ss|i)es$", w):  # noqa: SIM114
        w = m[1] + m[2]
    elif m := re.search(r"^(.+?)([^s])s$", w):
        w = m[1] + m[2]
    if m := re.search(r"^(.+?)eed$", w):
        if _MGR0.search(m[1]):
            w = w[:-1]
    elif (m := re.search(r"^(.+?)(ed|ing)$", w)) and _S_V.search(m[1]):
        w = m[1]
        if re.search(r"(at|bl|iz)$", w):
            w += "e"
        elif re.search(r"([^aeiouylsz])\1$", w):
            w = w[:-1]
        elif _CVC.search(w):
            w += "e"
    if (m := re.search(r"^(.+?)y$", w)) and _S_V.search(m[1]):
        w = m[1] + "i"
    if (m := _STEP2_RE.search(w)) and _MGR0.search(m[1]):
        w = m[1] + _STEP2[m[2]]
    if (m := _STEP3_RE.search(w)) and _MGR0.search(m[1]):
        w = m[1] + _STEP3[m[2]]
    # Nested on purpose: a step-4 ending that fails the measure must not fall
    # through to the -ion rule, so these cannot be merged into one condition.
    if m := _STEP4_RE.search(w):
        if _MGR1.search(m[1]):
            w = m[1]
    elif m := re.search(r"^(.+?)(s|t)(ion)$", w):  # noqa: SIM102
        # Orama keeps only what stands before the s or t: `adoption` is `adop`.
        if _MGR1.search(m[1]):
            w = m[1]
    if (m := re.search(r"^(.+?)e$", w)) and (
            _MGR1.search(m[1]) or (_MEQ1.search(m[1]) and not _CVC.search(m[1]))):
        w = m[1]
    if w.endswith("ll") and _MGR1.search(w):
        w = w[:-1]
    if first == "y":
        w = "y" + w[1:]
    return w


def _endings(spec: str) -> list[tuple[str, bool]]:
    """Endings from SPEC, "ending" or "ending/a" for one that only counts after а or я,
    longest first, as Snowball's among takes the longest that fits."""
    out = [(s.removesuffix("/a"), s.endswith("/a")) for s in spec.split()]
    return sorted(out, key=lambda x: -len(x[0]))


_RU_VOWELS = "аеиоуыэюя"
_RU_PERFECTIVE = _endings("в/a вши/a вшись/a ив ыв ивши ывши ившись ывшись")
_RU_REFLEXIVE = _endings("сь ся")
_RU_ADJECTIVE = _endings("ее ие ое ые ими ыми ей ий ой ый ем им ом ым его ого ему ому их ых ею ою ую юю ая яя")
_RU_PARTICIPLE = _endings("ем/a нн/a вш/a ющ/a щ/a ивш ывш ующ")
_RU_VERB = _endings("ла/a на/a ете/a йте/a ли/a й/a л/a ем/a н/a ло/a но/a ет/a ют/a ны/a ть/a ешь/a нно/a "
                    "ила ыла ена ейте уйте ите или ыли ей уй ил ыл им ым ен ило ыло ено ят ует уют ит ыт ены "
                    "ить ыть ишь ую ю")
_RU_NOUN = _endings("а ев ов е ие ье и еи ии ами ями иями й ей ией ий ой ам ем ием ом ям иям о у ах ях иях "
                    "ы ь ю ию ью я ия ья")


def _ru_cut(w: str, rv: int, endings: list[tuple[str, bool]]) -> str | None:
    """W less the longest of ENDINGS that lies in RV (from index RV on), or None when
    none does, or the one that does counts only after а or я and stands after neither."""
    for ending, after_a in endings:
        start = len(w) - len(ending)
        if start >= rv and w.endswith(ending):
            if after_a and not (start > rv and w[start - 1] in "ая"):
                return None
            return w[:start]
    return None


def stem_russian(word: str) -> str:
    """WORD's Snowball stem, as Orama's code (Snowball's own JavaScript) takes it."""
    w = word.replace("ё", "е")
    n = len(w)
    # RV starts after the first vowel; R2 after a vowel and a consonant, twice.
    rv = r2 = n
    i = 0
    while i < n and w[i] not in _RU_VOWELS:
        i += 1
    if i < n:
        rv = i = i + 1
        for vowel in (False, True, False):
            while i < n and (w[i] in _RU_VOWELS) != vowel:
                i += 1
            if i >= n:
                break
            i += 1
        else:
            r2 = i
    if (cut := _ru_cut(w, rv, _RU_PERFECTIVE)) is not None:
        w = cut
    else:
        w = _ru_cut(w, rv, _RU_REFLEXIVE) or w
        if (cut := _ru_cut(w, rv, _RU_ADJECTIVE)) is not None:
            w = _ru_cut(cut, rv, _RU_PARTICIPLE) or cut
        elif (cut := _ru_cut(w, rv, _RU_VERB)) is not None:
            w = cut
        else:
            w = _ru_cut(w, rv, _RU_NOUN) or w
    if w.endswith("и") and len(w) - 1 >= rv:
        w = w[:-1]
    for ending in ("ость", "ост"):
        if w.endswith(ending) and len(w) - len(ending) >= rv:
            if len(w) - len(ending) >= r2:
                w = w[:-len(ending)]
            break
    for ending in ("ейше", "ейш", "н", "ь"):
        if w.endswith(ending) and len(w) - len(ending) >= rv:
            if ending == "ь":
                w = w[:-1]
            else:
                if ending != "н":
                    w = w[:-len(ending)]
                if w.endswith("нн") and len(w) - 2 >= rv:
                    w = w[:-1]
            break
    return w


def _script(c: str) -> str:
    if (c.isdigit() and c.isascii()) or c == "_":
        return "any"
    name = unicodedata.name(c, "")
    return "cyrillic" if "CYRILLIC" in name else "latin" if "LATIN" in name or c in "ªº" else ""


@functools.lru_cache(maxsize=50_000)
def stem(word: str) -> str:
    """WORD's stem, for a word in lower case: English for Latin letters, Russian for
    Cyrillic, else the word itself."""
    scripts = {_script(c) for c in word} - {"any"}
    if scripts <= {"cyrillic"}:
        return stem_russian(word)
    return stem_english(word) if scripts == {"latin"} else word


def find_words(entries: list[Entry], text: str, inflections: bool = False, code: bool = False) -> list[Hit]:
    """Each word of ENTRIES in TEXT's prose, in order. Longer words are matched first and
    blanked out, so a retired "view" does not fire inside "feature view". With
    INFLECTIONS, inflected forms are looked for in what those leave (`hover cards`
    for `hover card`), as the editor's terms server finds them. With CODE, TEXT is a
    code file's comments, and the code names in what the words leave are read as
    their words too (`hoverCard`), before the inflections in the rest."""
    words = sorted(((w, pattern(w), e) for e in entries for w in e["words"]),
                   key=lambda x: len(x[0]), reverse=True)
    rules = near_rules(words) if inflections else []
    named = name_rules(words, inflections) if code else None
    hits = []
    for i, line in enumerate(prose(text), 1):
        found = []
        for word, regex, e in words:
            for m in regex.finditer(line):
                found.append(Hit(i, m.start(), m.group(0), word, e))
            line = regex.sub(lambda m: " " * len(m.group(0)), line)
        if named and line.strip():
            line, in_names = find_in_names(named, line, i)
            found += in_names
        if rules and line.strip():
            found += find_inflections(rules, line, i)
        hits += sorted(found, key=lambda h: h.col)
    return hits


class NearRule(NamedTuple):
    """An entry's word split into parts, compared token by token with prose."""
    word: str
    entry: Entry
    parts: list[tuple[str, str, bool]]  # each part in lower case, its stem, and whether it ends in *
    seps: list[str]  # what stands between part i and i+1: " " for any run of spaces, else the exact text


def near_rules(words: list[tuple[str, re.Pattern, Entry]]) -> list[NearRule]:
    """Rules for inflections, from WORDS and in their order, longest first. A word with
    text before its first part or after its last (`C++`) has none: the parts would not
    say where it ends; nor one with a * inside a part."""
    out = []
    for word, _, e in words:
        bare = word.strip()
        tokens = list(WORD_RUN.finditer(bare))
        if not tokens or tokens[0].start() != 0 or bare[tokens[-1].end():] not in ("", "*"):
            continue
        parts, seps, ok = [], [], True
        for k, t in enumerate(tokens):
            after = bare[t.end():tokens[k + 1].start() if k + 1 < len(tokens) else len(bare)]
            star = after.startswith("*")
            text = t.group(0).lower()
            parts.append((text, stem(text), star))
            if k + 1 < len(tokens):
                sep = after[1:] if star else after
                ok = ok and "*" not in sep
                seps.append(" " if sep.isspace() else sep)
        if ok:
            out.append(NearRule(word, e, parts, seps))
    return out


def find_inflections(rules: list[NearRule], line: str, n: int) -> list[Hit]:
    """Inflections of RULES' words on LINE, line N, what exact matches left of it. Each
    part of a word is the same as the token, or has the same stem, at least one by
    stem, with the same text between parts; a part ending in * matches only as
    written. Longest word first; a token is read once."""
    tokens = [(m.start(), m.end(), m.group(0).lower()) for m in WORD_RUN.finditer(line)]
    taken = [False] * len(tokens)
    hits = []
    for rule in rules:
        k = len(rule.parts)
        for i in range(len(tokens) - k + 1):
            if any(taken[i:i + k]) or not inflects(rule, line, tokens[i:i + k]):
                continue
            start, end = tokens[i][0], tokens[i + k - 1][1]
            hits.append(Hit(n, start, line[start:end], rule.word, rule.entry, True))
            taken[i:i + k] = [True] * k
    return hits


def inflects(rule: NearRule, line: str, tokens: list[tuple[int, int, str]]) -> bool:
    inflected = False
    for j, ((text, part_stem, star), (start, _, lower)) in enumerate(zip(rule.parts, tokens)):
        if j:
            between = line[tokens[j - 1][1]:start]
            if not (between.isspace() if rule.seps[j - 1] == " " else between == rule.seps[j - 1]):
                return False
        if star:
            if not lower.startswith(text):
                return False
        elif lower != text:
            if stem(lower) != part_stem:
                return False
            inflected = True
    return inflected


def find_retired(data: Terms, text: str, code: bool = False) -> list[Hit]:
    """Each retired word in TEXT's prose; with CODE, in its code names too."""
    settled = [e for e in data["entries"] if e["status"] == "settled"]
    return [h for h in find_words(settled, text, code=code) if h.word.lower() != h.entry["term"].lower()]


# --- code names ---------------------------------------------------------------------
#
# A code name in a comment (`hoverCard`, `hover_card`, `HOVER_CARD`, `HTTPServer`) is
# read as the words it is made of, as the editor's terms server reads it
# (src/core/codeNames.ts in hitm-ide): exact matches and inflections, never typos.
# names.json beside the tests holds names and their parts; the extension's tests
# check its splitter against the same file.

NAME_TOKEN = re.compile(r"\w+")


class NameRules(NamedTuple):
    rules: list[tuple[str, re.Pattern, Entry]]  # each word as spoken (`pop up`), longest first
    near: list[NearRule]
    words: dict[tuple[int, str], str]  # the entry's own word for each spoken one, by entry id and spoken word


def _kind(c: str) -> str:
    cat = unicodedata.category(c)
    return "U" if cat == "Lu" else "L" if cat in ("Ll", "Lo", "Lm") else "N" if cat[0] == "N" else ""


def name_parts(name: str) -> list[tuple[int, int]]:
    """The parts of NAME, by where they start and end in it: a run of capitals not
    followed by a small letter (`HTTP` in `HTTPServer`), a word with at most its first
    letter a capital, or digits on their own; digits after letters stay with them
    (`utf8`); `_` and other characters part none."""
    kinds = [_kind(c) for c in name]
    small = [unicodedata.category(c) == "Ll" for c in name]
    n, i, out = len(name), 0, []
    while i < n:
        if kinds[i] == "U":
            j = i
            while j < n and kinds[j] == "U":
                j += 1
            if j < n and small[j]:
                if j - i >= 2:  # the last capital starts the next word
                    out.append((i, j - 1))
                    i = j - 1
                    continue
            else:
                while j < n and kinds[j] == "N":
                    j += 1
                out.append((i, j))
                i = j
                continue
        j = i + (kinds[i] == "U")
        if j < n and kinds[j] == "L":
            while j < n and kinds[j] == "L":
                j += 1
            while j < n and kinds[j] == "N":
                j += 1
            out.append((i, j))
            i = j
            continue
        if kinds[i] == "N":
            j = i
            while j < n and kinds[j] == "N":
                j += 1
            out.append((i, j))
            i = j
            continue
        i += 1
    return out


def spoken(name: str):
    """NAME as words (`hover Card`), and the column in NAME of each column in them;
    None when it has fewer than two parts, as a code name has at least two."""
    parts = name_parts(name)
    if len(parts) < 2:
        return None
    starts, text = [], ""
    for s, t in parts:
        if text:
            text += " "
        starts.append(len(text))
        text += name[s:t]

    def column(at: int) -> int:
        k = len(starts) - 1
        while k > 0 and starts[k] > at:
            k -= 1
        return parts[k][0] + (at - starts[k])
    return text, column


def word_as_spoken(word: str) -> str | None:
    """WORD as a code name's words are compared with it: `pop-up` and `pop_up` are
    `pop up`; None when it does not start and end with a word (`C++`)."""
    bare = word.strip()
    if not re.match(r"\w", bare) or not re.search(r"\w\*?$", bare):
        return None
    return " ".join(p for p in re.split(r"(?:[^\w*]|_)+", bare) if p)


def name_rules(words: list[tuple[str, re.Pattern, Entry]], inflections: bool) -> NameRules:
    """Rules for code names from WORDS, the rules for prose, longest first. Two words of
    an entry that read alike as spoken (`hover card`, `hover-card`) are one rule, the
    term's when it is one of them, so a name is not flagged for the term itself."""
    own: dict[tuple[int, str], str] = {}
    rules = []
    for word, _, e in words:
        said = word_as_spoken(word)
        if not said:
            continue
        key = (e["id"], said.lower())
        if key not in own:
            rules.append((said, pattern(said), e))
        if key not in own or word.lower() == (e.get("term") or "").lower():
            own[key] = word
    rules.sort(key=lambda r: len(r[0]), reverse=True)
    return NameRules(rules, near_rules(rules) if inflections else [], own)


def find_in_names(named: NameRules, line: str, n: int) -> tuple[str, list[Hit]]:
    """The words of NAMED in the code names on LINE, line N, what the prose words left
    of it, and the line with every code name blanked, so inflections in prose are not
    looked for in one. Each hit keeps the whole name it is in, which a not-here mark
    of it names, and the entry's own word it stands for."""
    hits, out = [], line
    for m in NAME_TOKEN.finditer(line):
        said = spoken(m.group(0))
        if not said:
            continue
        text, column = said
        out = out[:m.start()] + " " * len(m.group(0)) + out[m.end():]
        found, rest = [], text
        for word, regex, e in named.rules:
            found += [Hit(n, x.start(), x.group(0), word, e) for x in regex.finditer(rest)]
            rest = regex.sub(lambda x: " " * len(x.group(0)), rest)
        if named.near and rest.strip():
            found += find_inflections(named.near, rest, n)
        for h in found:
            start, end = m.start() + column(h.col), m.start() + column(h.col + len(h.matched))
            word = named.words.get((h.entry["id"], h.word.lower()), h.word)
            hits.append(h._replace(col=start, matched=line[start:end], word=word,
                                   name=(m.start(), m.end(), m.group(0))))
    return out, hits


# --- code comments ------------------------------------------------------------------
#
# A code file is read in its comments only, found by Pygments' lexer for it (bundled
# in vendor/ as its wheel): its comments and docstrings, the markers that open and
# close them blanked, everything else blanked, line breaks kept, so a place's line and
# column hold in the file itself. The editor's terms server asks for them with
# `terms comments --serve`, so both read the same comments.

# --- not this idea here -------------------------------------------------------------

def not_here(e: Entry) -> list[dict]:
    """The places marked "not this idea here" for E: {path, word, near}."""
    return e.get("not_here") or []


def near(line: str, start: int, end: int) -> str:
    """What identifies a place on a prose LINE: the text from START to END with up to
    NEAR_WORDS words on each side, spaces collapsed."""
    before = WORD_RUN.findall(line[:start])[-NEAR_WORDS:]
    after = WORD_RUN.findall(line[end:])[:NEAR_WORDS]
    return " ".join([*before, " ".join(line[start:end].split()), *after])


def hit_near(lines: list[str], hit: Hit) -> str:
    """The words around HIT on its line; around the whole name for one in a code name."""
    start, end = hit.name[:2] if hit.name else (hit.col, hit.col + len(hit.matched))
    return near(lines[hit.line - 1], start, end)


def marks(hit: Hit, path: str, lines: list[str]) -> list[dict]:
    """The marks of HIT's entry that cover it in PATH, whose prose LINES it was found in.
    An inflection is marked by its text, as an editor marks a near match."""
    word = mark_word(hit).lower()
    own = [d for d in not_here(hit.entry) if d["path"] == path and d["word"].lower() == word]
    if not own:
        return []
    here = hit_near(lines, hit).lower()
    return [d for d in own if d["near"].lower() == here]


def mark_word(hit: Hit) -> str:
    """The word a mark of HIT keeps: the entry's word, an inflection's text as written,
    or in a code name the whole name."""
    if hit.name:
        return hit.name[2]
    return " ".join(hit.matched.split()) if hit.inflected else hit.word


def without_marked(hits: list[Hit], text: str, path: str) -> list[Hit]:
    """HITS less the places in PATH marked "not this idea here"."""
    if not any(d["path"] == path for h in hits for d in not_here(h.entry)):
        return hits
    lines = prose(text)
    return [h for h in hits if not marks(h, path, lines)]


def project_file(root: str, where: str) -> tuple[str, str, int | None, int | None]:
    """WHERE (PATH[:LINE[:COL]]) as the file's full path, its path in the project, and
    the line and column; exits when the file is not in the project."""
    m = PLACE.match(where)
    if not m:
        sys.exit("terms: @ needs PATH:LINE")
    path, line, col = m.group(1), m.group(2), m.group(3)
    full, real_root = os.path.realpath(os.path.expanduser(path)), os.path.realpath(root)
    if not full.startswith(real_root + os.sep):
        sys.exit(f"terms: {path} is not in the project {root}; not this idea here is kept for its files")
    rel = os.path.relpath(full, real_root).replace(os.sep, "/")
    return full, rel, int(line) if line else None, int(col) if col else None


def read_place(full: str, rel: str) -> str:
    try:
        with open(full, encoding="utf-8") as f:
            return f.read()
    except (OSError, UnicodeDecodeError) as exc:
        sys.exit(f"terms: cannot read {rel}: {getattr(exc, 'strerror', None) or exc}")


def span(hit: Hit) -> tuple[int, int]:
    """Where HIT starts and ends on its line: its whole name, for one in a code name."""
    return hit.name[:2] if hit.name else (hit.col, hit.col + len(hit.matched))


def entry_hits(data: Terms, e: Entry, text: str, rel: str, code: bool = False) -> list[Hit]:
    """E's words in TEXT, what is read of the file REL (CODE: a code file's comments),
    as the index finds them, and the texts marked there as near matches of them or
    whole code names (`rm -w`), which are not E's words."""
    hits = [h for h in find_words(indexed(data), text, inflections=True, code=code) if h.entry is e]
    own = {w.lower() for w in e["words"]}
    near_words = {d["word"].lower(): d["word"] for d in not_here(e)
                  if d["path"] == rel and d["word"].lower() not in own}
    if not near_words:
        return hits
    found = [(h.line, *span(h)) for h in hits]
    for i, line in enumerate(prose(text), 1):
        for word in near_words.values():
            hits += [Hit(i, m.start(), m.group(0), word, e) for m in pattern(word).finditer(line)
                     if not any(n == i and s < m.end() and m.start() < t for n, s, t in found)]
    return sorted(hits, key=lambda h: (h.line, h.col))


def hits_at(data: Terms, e: Entry, text: str, line: int, col: int | None, rel: str,
            hint: str = "", code: bool = False) -> list[Hit]:
    """E's words on LINE of TEXT, as the index finds them, and texts marked there as
    near matches of them; with COL, the one it falls in (in a code name, the name
    it is in). HINT ends the error when there is none."""
    on_line = [h for h in entry_hits(data, e, text, rel, code) if h.line == line]
    if col is not None:
        on_line = [h for h in on_line if span(h)[0] < col <= span(h)[1]]
    if not on_line:
        sys.exit(f"terms: no word of T{e['id']} at {rel}:{line}" + (f":{col}" if col else "")
                 + f" ({', '.join(e['words'])})" + hint)
    return on_line


def near_at(e: Entry, word: str, text: str, line: int, col: int | None, rel: str) -> list[Hit]:
    """WORD on LINE of TEXT's prose, a near match of E's words that an editor hinted;
    with COL, the one it falls in."""
    lines = prose(text)
    found = [Hit(line, m.start(), m.group(0), word, e)
             for m in pattern(word).finditer(lines[line - 1] if 0 < line <= len(lines) else "")]
    if col is not None:
        found = [h for h in found if h.col < col <= h.col + len(h.matched)]
    if not found:
        sys.exit(f"terms: no '{word}' at {rel}:{line}" + (f":{col}" if col else ""))
    return found


def mark_place(root: str, data: Terms, e: Entry, where: str, text: str | None = None,
               near_word: str = "") -> str:
    """Mark E's word at WHERE "not this idea here", in TEXT when given (an editor's
    unsaved text), else the file on disk. NEAR_WORD, when given, is marked there
    instead: a near match of E's words, kept as the word of the mark."""
    if e["status"] == "dismissed":
        sys.exit(f"terms: T{e['id']} is dismissed, so its words are not flagged anywhere")
    full, rel, line, col = project_file(root, where)
    if line is None:
        sys.exit(f"terms: not this idea here takes one place: terms rm {e['id']} @ {rel}:LINE")
    text, code = reading(rel, read_place(full, rel) if text is None else text)
    near_word = " ".join(near_word.split())
    if near_word.lower() in {w.lower() for w in e["words"]}:
        near_word = ""
    if near_word:
        found = near_at(e, near_word, text, line, col, rel)
    else:
        found = hits_at(data, e, text, line, col, rel, code=code)
    if len(found) > 1:
        cols = ", ".join(f"{h.col + 1} '{h.matched}'" for h in found)
        sys.exit(f"terms: {rel}:{line} has {len(found)} words of T{e['id']}; "
                 f"pick one with {rel}:{line}:COL (COL {cols})")
    hit, lines = found[0], prose(text)
    if marks(hit, rel, lines):
        return f"T{e['id']} '{hit.matched}' at {rel}:{line} is already marked not this idea here"
    mark = {"path": rel, "word": mark_word(hit), "near": hit_near(lines, hit)}
    e.setdefault("not_here", []).append(mark)
    same = len(covered(data, e, mark, text, lines, code))
    also = f" (and {same - 1} more in {rel} with the same words around it)" if same > 1 else ""
    return f"T{e['id']} '{hit.matched}' at {rel}:{line}: not this idea here{also}"


def covered(data: Terms, e: Entry, mark: dict, text: str, lines: list[str], code: bool = False) -> list[Hit]:
    """The places of E in TEXT, whose prose is LINES, that MARK covers."""
    return [h for h in entry_hits(data, e, text, mark["path"], code) if mark in marks(h, mark["path"], lines)]


def unmark_place(root: str, data: Terms, e: Entry, where: str, text: str | None = None) -> str:
    """Take back "not this idea here" for E at WHERE, or everywhere in its file; at a
    place, in TEXT when given (an editor's text, unsaved edits included), else the
    file on disk."""
    full, rel, line, col = project_file(root, where)
    own = [d for d in not_here(e) if d["path"] == rel]
    if line is None:
        if not own:
            sys.exit(f"terms: T{e['id']} has no place marked not this idea here in {rel}")
        gone = own
    else:
        text, code = reading(rel, read_place(full, rel) if text is None else text)
        lines = prose(text)
        hint = f"; terms {e['id']} lists its marks with the lines they cover now"
        gone = [d for h in hits_at(data, e, text, line, col, rel, hint, code) for d in marks(h, rel, lines)]
        if not gone:
            sys.exit(f"terms: T{e['id']} is not marked not this idea here at {rel}:{line}{hint}")
    e["not_here"] = [d for d in not_here(e) if d not in gone]
    n = len(gone)
    return f"T{e['id']}: {n} place{'s' * (n != 1)} in {rel} counted again"


def marked_lines(root: str, data: Terms, e: Entry) -> list[str]:
    """E's marks, each with the lines it covers now, or why it covers none."""
    out, texts = [], {}
    for d in sorted(not_here(e), key=lambda d: (d["path"], d["near"].lower())):
        path = d["path"]
        if path not in texts:
            try:
                with open(os.path.join(root, path), encoding="utf-8") as f:
                    texts[path] = reading(path, f.read())
            except (OSError, UnicodeDecodeError):
                texts[path] = None
        if texts[path] is None:
            out.append(f"  {path}  '{d['word']}'  ({d['near']})  file not found")
            continue
        text, code = texts[path]
        at = [h.line for h in covered(data, e, d, text, prose(text), code)]
        where = ", ".join(f"{path}:{n}" for n in at) if at else f"{path}  no longer found: the words around it changed"
        out.append(f"  {where}  '{d['word']}'  ({d['near']})")
    return out


def check(root: str, data: Terms, paths: list[str], record_hits: bool) -> int:
    """Print path:line for each retired word in PATHS (- is stdin), adding each as a
    sighting when RECORD_HITS. Returns the number of hits."""
    session = os.environ.get(SESSION_ENV, "")
    total = 0
    for path in paths:
        if path == "-":
            text, label = sys.stdin.read(), "-"
        else:
            try:
                with open(path, encoding="utf-8") as f:
                    text = f.read()
            except (OSError, UnicodeDecodeError) as exc:
                print(f"terms: cannot read {path}: {exc}", file=sys.stderr)
                continue
            label = stored_place(root, path).replace(os.sep, "/")
        text, code = reading(path, text) if path != "-" else (text, False)
        hits = find_retired(data, text, code)
        if path != "-":
            hits = without_marked(hits, text, label)
        for hit in hits:
            print(f"{label}:{hit.line}: '{hit.matched}' -> '{hit.entry['term']}' (T{hit.entry['id']})")
            if record_hits:
                where = CONVERSATION if path == "-" else f"{label}:{hit.line}"
                add_sighting(hit.entry, hit.word, where, session)
            total += 1
    return total


# --- index --------------------------------------------------------------------------
#
# ADR 20261221-084942: `places` keeps the index; the terms provider
# (places_provider_terms.py) finds where the words of every entry that is not
# dismissed appear: in the project's Markdown, read the way check reads prose, in its
# code files' comments, code names read as their words, and in conversations;
# inflections too. Its part of the index starts over when the words change, and a
# file is read again when its not-here marks do.

def indexed(data: Terms) -> list[Entry]:
    return [e for e in data["entries"] if e["status"] != "dismissed"]


def words_key(entries: list[Entry]) -> str:
    words = sorted(w.lower() for e in entries for w in e["words"])
    return hashlib.sha1(json.dumps(words, ensure_ascii=False).encode()).hexdigest()


def marks_key(entries: list[Entry], path: str) -> str:
    """A hash of the places in PATH marked "not this idea here", "" when there are none,
    so a file is read again when its marks change."""
    own = sorted([name(e), d["word"].lower(), d["near"].lower()]
                 for e in entries for d in not_here(e) if d["path"] == path)
    return hashlib.sha1(json.dumps(own, ensure_ascii=False).encode()).hexdigest() if own else ""


# --- the glossary in the index ----------------------------------------------------
#
# ADR 20261208-160149: glossary sync runs as the terms provider's step when the index
# runs, and its conflicts are kept in the provider's part of the index.

def glossary_lines(root: str, settings: dict) -> dict[str, int]:
    """Where each entry starts in the glossary, by its term in lower case."""
    try:
        with open(os.path.join(root, settings["path"]), encoding="utf-8") as f:
            g = split_glossary(f.read(), settings, Template(settings["entry"]))
    except (OSError, UnicodeDecodeError, TemplateError):
        return {}
    return {c.entry["term"].lower(): c.line for c in g.chunks if c.entry}


def index_glossary(root: str, data: Terms, index: dict) -> None:
    """Once a glossary sync has run, run it again when the glossary or the list changed
    since the last index, and keep the conflicts it leaves (or why it could not run)
    in the index for the editor to show."""
    if data.get("base") is None:
        index["glossary"] = {}
        return
    settings = glossary_settings(data)
    full = os.path.join(root, settings["path"])
    if index["glossary"].get("stamp") == [file_sha(full), file_sha(terms_path(root))]:
        return
    record: dict[str, Any] = {"path": settings["path"], "problem": "", "conflicts": []}
    try:
        left = glossary_sync(root, data)
    except SystemExit as stop:
        record["problem"] = str(stop.code).removeprefix("terms: ")
        print(stop.code, file=sys.stderr)
        left = []
    lines = glossary_lines(root, settings)
    shown = settings["path"]
    record["conflicts"] = [{"term": conflict_term(c), "why": c.why, "terms": conflict_mine(c),
                            "glossary": describe(c.theirs), "line": lines.get(c.key, 0),
                            "choices": [{"take": side, "does": does}
                                        for _, side, does in conflict_options(c, shown) if side]}
                           for c in left]
    record["stamp"] = [file_sha(full), file_sha(terms_path(root))]  # as sync left them
    index["glossary"] = record


def where_text(data: Terms, index: dict, ref: str) -> str:
    """Every place the words of the entry REF names (a number, a term or any of its
    words) appear in the index, as path:line."""
    n = number(ref)
    if n is not None:
        e = entry(data, n)
    else:
        e = by_term(data, ref) or (known_word(data, ref) or (None, ""))[0]
        if e is None:
            sys.exit(f"terms: '{ref}' is not a word of any entry: terms propose, or terms alias")
    if e["status"] == "dismissed":
        sys.exit(f"terms: T{e['id']} is dismissed, so its words are not indexed")
    places = sorted((path, hit[0], hit[2], hit[3], len(hit) > 4)
                    for path, hit in places_core.file_places(index, "terms") if hit[3] in e["words"])
    # Conversations oldest first, each place in the order it was said.
    talk = [(sid, hit) for sid, hit in places_core.talk_places(index, "terms") if hit[7] in e["words"]]
    head = f"T{e['id']} {name(e)} ({e['status']})"
    if not places and not talk:
        return f"{head}: none of its words appear in the project's Markdown, code comments or conversations"

    def note(word: str, inflected: bool) -> str:
        retired = e["status"] == "settled" and word.lower() != e["term"].lower()
        said = (f"inflection of retired '{word}'" if retired else f"inflection of '{word}'") if inflected \
            else "retired" if retired else ""
        return f" ({said})" if said else ""

    counts = []
    if places:
        files = len({p[0] for p in places})
        counts.append(f"{len(places)} places in {files} file{'s' * (files != 1)}")
    if talk:
        talks = len({sid for sid, _ in talk})
        counts.append(f"{len(talk)} places in {talks} conversation{'s' * (talks != 1)}")
    lines = [f"{head}: {', '.join(counts)}"]
    for path, line, matched, word, inflected in places:
        lines.append(f"{path}:{line}: {matched}{note(word, inflected)}")
    for sid, hit in talk:
        said = places_core.transcript_line(index, sid, hit)
        lines.append(f"{places_core.talk_label(index, sid, hit)}: {hit[6]}{note(hit[7], len(hit) > 8)}"
                     + (f": {said}" if said else ""))
    return "\n".join(lines)


# --- output -------------------------------------------------------------------------

def counts(entries: list[Entry]) -> dict[str, int]:
    return {s: sum(e["status"] == s for e in entries) for s in ("open", "settled", "dismissed")}


def clip(text: str, width: int) -> str:
    text = " ".join(text.split())
    return text if len(text) <= width else text[: width - 1] + "…"


def words_cell(e: Entry) -> str:
    """The words to show for E (retired ones once settled), each with its sighting count."""
    words = retired_words(e) if e["status"] == "settled" else list(e["words"])
    return ", ".join(f"{w} {len(e['words'][w])}" for w in words)


def table(data: Terms, width: int, colour: bool) -> str:
    entries = [e for e in data["entries"] if e["status"] != "dismissed"]
    c = counts(data["entries"])
    header = f"{c['open']} open, {c['settled']} settled" + (
        f", {c['dismissed']} dismissed" if c["dismissed"] else "")
    if not entries:
        return (EMPTY + "\n" + header) if c["dismissed"] else EMPTY
    free = max(width - 16, 30)
    w_term, w_idea = max(free * 22 // 100, 10), max(free * 38 // 100, 10)
    w_words = max(free - w_term - w_idea, 10)
    lines = [f"{'#':>4}  {'status':<7}  {'term / rec':<{w_term}}  {'idea':<{w_idea}}  words (sightings)"]
    entries.sort(key=lambda e: (e["status"] != "open", e["id"] if e["status"] == "open" else -e["id"]))
    for e in entries:
        status = f"{e['status']:<7}"
        if colour and e["status"] == "open":
            status = YELLOW + status + RESET
        name = e["term"] if e["status"] == "settled" else e["rec"]
        lines.append(f"{'T' + str(e['id']):>4}  {status}  {clip(name, w_term):<{w_term}}  "
                     f"{clip(e['idea'], w_idea):<{w_idea}}  {clip(words_cell(e), w_words)}".rstrip())
    lines.append(header)
    return "\n".join(lines)


def show(e: Entry, root: str | None = None, data: Terms | None = None) -> str:
    """E with every sighting and, given ROOT and DATA, where it is marked not this idea here."""
    state = {"settled": f"settled {e['settled']}", "dismissed": "dismissed"}.get(e["status"], "open")
    lines = [f"T{e['id']} {state} (proposed {e['created']})", f"idea:  {e['idea']}"]
    if e["status"] == "settled":
        lines.append(f"term:  {e['term']}")
    if e["rec"]:
        lines.append(f"rec:   {e['rec']}")
    lines.append("words:")
    for word, sightings in e["words"].items():
        mark = " (term)" if e["status"] == "settled" and word == e["term"] else ""
        lines.append(f"  {word}{mark}")
        for s in sightings:
            lines.append(f"    {s['where']}  {s['date']}" + (f"  {s['session'][:8]}" if s["session"] else ""))
    if not_here(e):
        lines.append("not this idea here:")
        if root is None or data is None or e["status"] == "dismissed":
            lines += [f"  {d['path']}  '{d['word']}'  ({d['near']})" for d in not_here(e)]
        else:
            lines += marked_lines(root, data, e)
    return "\n".join(line.rstrip() for line in lines)


def term_list(data: Terms, name: str) -> str:
    """The settled terms and open count, as injected at session start."""
    settled = [e for e in data["entries"] if e["status"] == "settled"]
    n_open = counts(data["entries"])["open"]
    if not settled and not n_open:
        return f"No terms in {name} yet."
    lines = [f"## Settled terms in {name}", ""]
    for e in settled:
        retired = ", ".join(f"`{w}`" for w in retired_words(e))
        lines.append(f"- **{e['term']}** (T{e['id']}): {e['idea']}" + (f" Not: {retired}." if retired else ""))
    if not settled:
        lines.append("None yet.")
    if n_open:
        recs = ", ".join(f"T{e['id']} (rec `{e['rec']}`)" for e in data["entries"] if e["status"] == "open")
        lines += ["", f"Open: {recs}. Use the recommended word until the user settles it."]
    return "\n".join(lines)


def statusline(inner: list[str], start: str | None) -> None:
    """Print "terms:N" for the project of the status-line payload on stdin (or of
    START); with INNER, run it on the same payload and append the segment to its first line."""
    payload = "" if sys.stdin.isatty() else sys.stdin.read()
    try:
        info = json.loads(payload) if payload.strip() else {}
    except ValueError:
        info = {}
    if not isinstance(info, dict):
        info = {}
    if start is None:
        start = (info.get("workspace") or {}).get("project_dir") or info.get("cwd") or os.getcwd()
    n = counts(load(project_root(start))["entries"])["open"]
    segment = f"terms:{n}"
    if not os.environ.get("NO_COLOR"):
        segment = (YELLOW if n else DIM) + segment + RESET
    output = ""
    if inner:
        with contextlib.suppress(OSError, subprocess.SubprocessError):
            output = subprocess.run(inner, input=payload, text=True, capture_output=True,
                                    timeout=10).stdout
    lines = output.splitlines() or [""]
    lines[0] = f"{lines[0]}  {segment}" if lines[0] else segment
    print("\n".join(lines))


# --- glossary -----------------------------------------------------------------------
#
# A template maps a settled term to the glossary's text and back. It is fixed text with
# fields: {term}, {idea} and {retired|SEP} (the retired words, joined by SEP); a part in
# [...] is left out when a field in it is empty; \[ \] \{ \} \\ are literal. The settings
# also say the text between two entries and, when needed, where the entries sit: after
# one line, before another. Text before the first entry and after the last is the
# file's own and is kept as it is. Code builds a writer and a reader from them; a template is trusted only
# when reading a glossary and writing it back gives the same text (round_trip).

GLOSSARY_DEFAULTS = {
    "path": "GLOSSARY.md",
    "entry": "## {term}\n\n{idea}[\n\nNot: `{retired|`, `}`.]",
    "after": "",  # a line the entries follow, when text before them looks like entries
    "before": "",  # a line that ends them, when text after them looks like entries
    "between": "\n\n",
    "order": "term",  # where a new entry goes: "term" sorts it in, "end" appends it
}
GLOSSARY_USAGE = "glossary analyze [PATH] [--settings FILE|-] [--yes] | glossary sync [--take terms|glossary [TERM...]]"
NEW_GLOSSARY = "# Glossary\n\n"  # the start of a glossary that sync creates
GLOSSARY_FIELDS = ("term", "idea", "retired")

Node = tuple  # ("text", str) | ("field", name, sep) | ("part", [Node, ...])


class TemplateError(ValueError):
    """A template or glossary settings that cannot work."""


class Chunk(NamedTuple):
    """One entry's text in the glossary, with what it reads as (None when it does not fit)."""
    line: int
    text: str
    entry: dict | None


class Glossary(NamedTuple):
    """A glossary cut around its entries: HEAD + entries (each followed by its gap) + FOOT."""
    head: str
    chunks: list[Chunk]
    gaps: list[str]
    foot: str


def parse_template(text: str) -> list[Node]:
    """TEXT as nodes; raises TemplateError naming what is wrong."""
    stack: list[list[Node]] = [[]]
    literal: list[str] = []
    i = 0

    def flush() -> None:
        if literal:
            stack[-1].append(("text", "".join(literal)))
            literal.clear()

    while i < len(text):
        c = text[i]
        if c == "\\" and i + 1 < len(text):
            literal.append(text[i + 1])
            i += 2
            continue
        if c == "{":
            end = text.find("}", i)
            if end < 0:
                raise TemplateError(f"a field is not closed: {text[i:i + 20]!r}")
            field, _, sep = text[i + 1:end].partition("|")
            if field not in GLOSSARY_FIELDS:
                raise TemplateError(f"unknown field {{{field}}}; fields are {{term}}, {{idea}} and {{retired|SEP}}")
            if sep and field != "retired":
                raise TemplateError(f"only {{retired}} takes a separator, not {{{field}}}")
            flush()
            stack[-1].append(("field", field, sep))
            i = end + 1
            continue
        if c == "[":
            flush()
            stack.append([])
        elif c == "]":
            if len(stack) == 1:
                raise TemplateError("a ] closes no [")
            flush()
            inner = stack.pop()
            stack[-1].append(("part", inner))
        else:
            literal.append(c)
        i += 1
    if len(stack) > 1:
        raise TemplateError("a [ is not closed")
    flush()
    nodes = stack[0]
    names = [n[1] for n in walk(nodes) if n[0] == "field"]
    for field in set(names):
        if names.count(field) > 1:
            raise TemplateError(f"{{{field}}} appears twice")
    if not any(n[0] == "field" and n[1] == "term" for n in nodes):
        raise TemplateError("the template needs {term}, outside any [...]")
    return nodes


def walk(nodes: list[Node]):
    for n in nodes:
        yield n
        if n[0] == "part":
            yield from walk(n[1])


def render_nodes(nodes: list[Node], entry: dict, optional: bool = False) -> str | None:
    """The text for ENTRY; None for an optional part with an empty field, which is left out."""
    out = []
    for n in nodes:
        if n[0] == "text":
            out.append(n[1])
        elif n[0] == "field":
            value = entry.get(n[1])
            value = (n[2] or ", ").join(value or []) if n[1] == "retired" else (value or "")
            if not value and optional:
                return None
            out.append(value)
        else:
            out.append(render_nodes(n[1], entry, True) or "")
    return "".join(out)


def regex_nodes(nodes: list[Node], optional: bool) -> str:
    out = []
    for n in nodes:
        if n[0] == "text":
            out.append(re.escape(n[1]))
        elif n[0] == "field":
            some = "+" if optional else "*"
            out.append(f"(?P<{n[1]}>[^\\n]{some}?)" if n[1] == "term" else f"(?P<{n[1]}>.{some}?)")
        else:
            out.append(f"(?:{regex_nodes(n[1], True)})?")
    return "".join(out)


class Template:
    """A glossary entry's template: render() writes an entry, read() reads one back."""

    def __init__(self, text: str):
        self.nodes = parse_template(text)
        self.regex = re.compile(regex_nodes(self.nodes, False), re.S)
        first = self.nodes[0]
        # Entries are found by the line their first fixed text starts.
        self.start = first[1].split("\n")[0] if first[0] == "text" else ""
        self.sep = next((n[2] for n in walk(self.nodes) if n[0] == "field" and n[1] == "retired"), "") or ", "

    def render(self, entry: dict) -> str:
        return render_nodes(self.nodes, entry) or ""

    def read(self, text: str) -> dict | None:
        """The entry TEXT holds, or None when it does not fit the template."""
        m = self.regex.fullmatch(text)
        if not m or not m.group("term"):
            return None
        retired = m.groupdict().get("retired") or ""
        entry = {"term": m.group("term"), "idea": m.groupdict().get("idea") or "",
                 "retired": retired.split(self.sep) if retired else []}
        return entry if self.render(entry) == text else None


def glossary_settings(data: Terms) -> dict:
    return {**GLOSSARY_DEFAULTS, **data.get("other", {}).get("glossary", {})}


def line_at(text: str, pos: int) -> int:
    return text.count("\n", 0, pos) + 1


def find_line(text: str, line: str, start: int) -> int:
    """Where the line LINE starts in TEXT at or after START, or -1."""
    for m in re.finditer(r"^" + re.escape(line) + r"$", text, re.M):
        if m.start() >= start:
            return m.start()
    return -1


def split_glossary(text: str, settings: dict, template: Template) -> Glossary:
    """TEXT cut around its entries, each read with TEMPLATE."""
    start = 0
    if settings["after"]:
        at = find_line(text, settings["after"], 0)
        if at < 0:
            raise TemplateError(f"the glossary has no line {settings['after']!r} for the entries to follow")
        start = text.find("\n", at)
        start = len(text) if start < 0 else start + 1
    end = len(text)
    if settings["before"]:
        at = find_line(text, settings["before"], start)
        if at < 0:
            raise TemplateError(f"the glossary has no line {settings['before']!r} after its entries")
        end = at
    region = text[start:end]
    body = region.lstrip("\n")
    lead = region[:len(region) - len(body)]
    if template.start:
        cuts = [m.start() for m in re.finditer(r"^" + re.escape(template.start), body, re.M)]
    else:
        between = settings["between"]
        cuts, pos = ([0] if body.strip() else []), 0
        while between and (pos := body.find(between, pos)) >= 0:
            pos += len(between)
            if body[pos:].strip():
                cuts.append(pos)
    foot = text[end:]
    if not cuts:
        return Glossary(text[:end], [], [], foot)
    head = text[:start] + lead + body[:cuts[0]]
    chunks, gaps = [], []
    for i, cut in enumerate(cuts):
        piece = body[cut:cuts[i + 1] if i + 1 < len(cuts) else len(body)]
        entry_text = piece.rstrip("\n")
        entry = template.read(entry_text)
        if entry is None and i + 1 == len(cuts) and not settings["before"]:
            # With nothing to end the entries, the last one runs to the end of the file:
            # it ends at the last line it still reads up to, and the rest is the team's.
            ends = [m.start() for m in re.finditer("\n", entry_text)]
            for at in reversed(ends):
                if (entry := template.read(entry_text[:at])) is not None:
                    rest = piece[at:]
                    kept = rest.lstrip("\n")
                    piece, foot = piece[:at] + rest[:len(rest) - len(kept)], kept + foot
                    entry_text = piece.rstrip("\n")
                    break
        line = line_at(text, start + len(lead) + cut)
        chunks.append(Chunk(line, entry_text, entry))
        gaps.append(piece[len(entry_text):])
    return Glossary(head, chunks, gaps, foot)


def read_glossary(text: str, settings: dict) -> tuple[list[dict], list[tuple[int, str]]]:
    """The entries TEXT holds, and the places that do not fit the settings, as
    (line, why). The text must round-trip for the entries to be trusted."""
    template = Template(settings["entry"])
    g = split_glossary(text, settings, template)
    misfits = []
    for i, c in enumerate(g.chunks):
        if c.entry is None:
            misfits.append((c.line, f"does not fit the template: {clip(c.text, 60)!r}"))
        elif i + 1 < len(g.chunks) and g.gaps[i] != settings["between"]:
            misfits.append((c.line, f"is followed by {g.gaps[i]!r}, not {settings['between']!r}"))
    return [c.entry for c in g.chunks if c.entry is not None], misfits


def write_glossary(text: str | None, settings: dict, entries: list[dict]) -> str:
    """TEXT with its entries replaced by ENTRIES, everything else kept; a new glossary
    when TEXT is None."""
    template = Template(settings["entry"])
    body = settings["between"].join(template.render(e) for e in entries)
    if text is None:
        head = NEW_GLOSSARY + (settings["after"] + "\n\n" if settings["after"] else "")
        return head + body + "\n" if body else head.rstrip("\n") + "\n"
    g = split_glossary(text, settings, template)
    if g.chunks:
        tail = g.gaps[-1] if body else ""
        return g.head + body + tail + g.foot
    if not body:
        return text
    # The first entries: after the file's own text, a blank line apart.
    head = g.head.rstrip("\n")
    return (head + "\n\n" if head else "") + body + "\n" + ("\n" + g.foot if g.foot else "")


def round_trip(text: str, settings: dict) -> list[tuple[int, str]]:
    """Where TEXT stops the settings from being trusted: what does not fit, and
    whether writing the entries back changes the file."""
    try:
        entries, misfits = read_glossary(text, settings)
    except TemplateError as exc:
        return [(0, str(exc))]
    if not misfits and write_glossary(text, settings, entries) != text:
        misfits.append((0, "writing the entries back changes the file"))
    return misfits


# --- glossary sync ------------------------------------------------------------------
#
# Each term is compared in three versions: the list's, the glossary's, and the base, as
# both were at the last sync (kept in the local file). The side that differs from the
# base changed and wins; with no base, or when both changed, the term is a conflict for
# the user. Only the fields the template has are compared: the rest lives in the list.

class Change(NamedTuple):
    key: str  # the term, lower case
    mine: dict | None  # the list's version (None: not a settled term there)
    theirs: dict | None  # the glossary's version (None: no entry there)
    why: str  # for a conflict
    retired_for: str = ""  # the glossary defines a word the list retires for this term: only removing it settles it


def template_fields(settings: dict) -> set[str]:
    return {n[1] for n in walk(Template(settings["entry"]).nodes) if n[0] == "field"}


def view(entry: dict, fields: set[str]) -> dict:
    """ENTRY with only the fields the glossary holds."""
    held = {f: entry.get(f, [] if f == "retired" else "") for f in ("idea", "retired") if f in fields}
    return {"term": entry["term"], **held}


def list_view(e: Entry, fields: set[str]) -> dict:
    return view({"term": e["term"], "idea": e["idea"], "retired": retired_words(e)}, fields)


def describe(v: dict | None) -> str:
    if v is None:
        return "(none)"
    parts = [" ".join(v.get("idea", "").split()) or "(no idea)"]
    if v.get("retired"):
        parts.append("not: " + ", ".join(v["retired"]))
    return clip("; ".join(parts), 90)


def apply_to_list(data: Terms, key: str, theirs: dict | None, now_entries: dict[str, Entry]) -> str:
    """Make the list match the glossary's version of a term; returns what was done,
    or raises ValueError when a word belongs to another entry."""
    e = now_entries.get(key)
    if theirs is None:
        e["status"] = "dismissed"
        return f"dismissed T{e['id']} {e['term']}"
    term, retired = theirs["term"], theirs.get("retired")
    for word in [term] + (retired or []):
        found = known_word(data, word)
        if found and found[0] is not e:
            other = found[0]
            raise ValueError(f"'{word}' is a word of T{other['id']} {name(other)} ({other['status']})")
    if e is None:
        e = {"id": data["next_id"], "status": "settled", "idea": "", "rec": term, "term": term,
             "words": {}, "created": now(), "settled": now()}
        data["entries"].append(e)
        data["next_id"] += 1
        done = f"added T{e['id']} {term}"
    else:
        done = f"updated T{e['id']} {term}"
    if "idea" in theirs:
        e["idea"] = theirs["idea"]
    words = {term: e["words"].get(term, [])}
    for w in (retired if retired is not None else retired_words(e)):
        words[w] = e["words"].get(w, [])
    gone = set(e["words"]) - set(words)
    e["words"], e["term"], e["rec"] = words, term, term
    e["not_here"] = [d for d in not_here(e) if d["word"] not in gone]
    return done


def place(entries: list[dict], new: dict, order: str) -> None:
    """Put NEW among ENTRIES: sorted in by term, or at the end."""
    if order == "term":
        for i, e in enumerate(entries):
            if e["term"].lower() > new["term"].lower():
                entries.insert(i, new)
                return
    entries.append(new)


def ask_line(prompt: str) -> str | None:
    """The answer typed at PROMPT, lower case; None at the end of input (Ctrl-D)."""
    try:
        return input(prompt).strip().lower()
    except EOFError:
        print()
        return None


def conflict_term(c: Change) -> str:
    return c.mine["term"] if c.mine else c.theirs["term"]


def conflict_mine(c: Change) -> str:
    return f"a retired word of {c.retired_for}" if c.retired_for else describe(c.mine)


def conflict_sides(c: Change, shown: str) -> str:
    """Both versions of a conflicted term, one line each."""
    width = max(len(TERMS_FILE), len(shown)) + 2
    return f"  {TERMS_FILE + ':':{width}}{conflict_mine(c)}\n  {shown + ':':{width}}{describe(c.theirs)}"


def conflict_options(c: Change, shown: str) -> list[tuple[str, str | None, str]]:
    """The ways to settle conflict C, as (key, side that wins or None to skip, what it does)."""
    term = conflict_term(c)
    if c.retired_for:
        options = [("r", "terms", f"remove '{term}' from {shown}; {c.retired_for} stays the term")]
    elif c.theirs is None:
        options = [("t", "terms", f"keep '{term}': put it back into {shown}"),
                   ("g", "glossary", f"drop '{term}': dismiss it in {TERMS_FILE}, as {shown} has")]
    elif c.mine is None:
        options = [("t", "terms", f"remove '{term}' from {shown}, as {TERMS_FILE} has"),
                   ("g", "glossary", f"keep '{term}': settle it in {TERMS_FILE} again")]
    else:
        options = [("t", "terms", f"keep {TERMS_FILE}'s version of '{term}' and write it into {shown}"),
                   ("g", "glossary", f"keep {shown}'s version of '{term}' and write it into {TERMS_FILE}")]
    return [*options, ("s", None, "skip for now: nothing changes, and the next sync asks again")]


def ask_conflict(c: Change, shown: str) -> str | None:
    """Ask in the terminal how to settle conflict C: "terms" (terms.json's side wins),
    "glossary" (the glossary's side wins) or None (skip it for now)."""
    term = conflict_term(c)
    options = conflict_options(c, shown)
    print(f"\nConflict on '{term}': {c.why}.")
    print(conflict_sides(c, shown))
    print(f"What should happen to '{term}'?")
    for key, _, what in options:
        print(f"  {key}  {what}")
    letters = "/".join(key for key, _, _ in options)
    while True:
        answer = ask_line(f"Type {letters}: ")
        if answer is None:
            return None
        for key, choice, _ in options:
            if answer == key:
                return choice
        print(f"  '{answer}' is not one of {letters}.")


def glossary_sync(root: str, data: Terms, take: str | None = None, only: str | None = None,
                  ask: bool = False, quiet: bool = False) -> list[Change]:
    """Bring the list and the glossary in step. Prints what changed on each side and the
    conflicts left, unless QUIET; returns the conflicts left. TAKE ("terms" or "glossary") settles
    conflicts, all or only the term ONLY; ASK asks about each one in the terminal."""
    settings = glossary_settings(data)
    configured = "glossary" in data["other"]
    full = os.path.join(root, settings["path"])
    shown = settings["path"]
    try:
        with open(full, encoding="utf-8") as f:
            text = f.read()
    except FileNotFoundError:
        text = None
    fields = template_fields(settings)
    theirs_list: list[dict] = []
    if text is not None and not configured:
        # Only a model can tell a team's entries from its other headings.
        sys.exit(f"terms: {shown} was not written by terms and has no glossary settings yet, so nothing "
                 "was synced.\nRun terms glossary analyze to learn how this glossary is written.")
    if text is not None:
        problems = round_trip(text, settings)
        if not problems and not read_glossary(text, settings)[0] and text.strip():
            # Settings that match nothing read back any file unchanged: a style that
            # changed would look like an empty glossary and get entries in the old one.
            if data.get("base"):
                problems = [(0, "they read none of the entries synced before; has the style changed?")]
            elif {key: settings[key] for key in SETTING_KEYS} != NO_ENTRIES:
                problems = [(0, "they read no entries from it")]
        if problems:
            where = "\n".join(f"  {shown}:{line}: {why}" if line else f"  {why}" for line, why in problems)
            sys.exit(f"terms: {shown} does not fit the glossary settings, so nothing was synced:\n{where}\n"
                     "Run terms glossary analyze to learn how this glossary is written.")
        theirs_list, _ = read_glossary(text, settings)
    theirs = {}
    for g in theirs_list:
        if g["term"].lower() in theirs:
            sys.exit(f"terms: {shown} defines '{g['term']}' twice; keep one")
        theirs[g["term"].lower()] = view(g, fields)
    settled = {e["term"].lower(): e for e in data["entries"] if e["status"] == "settled"}
    mine = {k: list_view(e, fields) for k, e in settled.items()}
    base = data.get("base") or {}
    new_base: dict[str, dict] = {}
    to_glossary: dict[str, dict | None] = {}
    to_list: dict[str, dict | None] = {}
    conflicts: list[Change] = []
    for key in sorted(set(mine) | set(theirs) | set(base)):
        m, t, b = mine.get(key), theirs.get(key), base.get(key)
        if m == t:
            if m is not None:
                new_base[key] = m
            continue
        if b is not None and m == b:
            if t is None:
                conflicts.append(Change(key, m, t, f"{shown} no longer has it, but {TERMS_FILE} does"))
            else:
                to_list[key] = t
        elif b is not None and t == b:
            to_glossary[key] = m
        elif m is None and b is None:
            retired_by = known_word(data, t["term"])
            if retired_by and retired_by[0]["status"] == "settled":
                by = f"'{retired_by[0]['term']}' (T{retired_by[0]['id']})"
                why = f"{shown} defines it, but {TERMS_FILE} retires the word for {by}"
                conflicts.append(Change(key, None, t, why, by))
            else:
                to_list[key] = t
        elif t is None and b is None:
            to_glossary[key] = m
        else:
            if b is None:
                why = f"{TERMS_FILE} and {shown} define it differently, and were never synced"
            elif m is None:
                why = f"{TERMS_FILE} no longer has it settled, and {shown} changed it since the last sync"
            elif t is None:
                why = f"{shown} removed it, and {TERMS_FILE} changed it since the last sync"
            else:
                why = f"{TERMS_FILE} and {shown} both changed it since the last sync"
            conflicts.append(Change(key, m, t, why))
    left: list[Change] = []
    for c in conflicts:
        choice = take if take and (only is None or only.lower() == c.key) else None
        if c.retired_for and choice == "glossary":
            choice = None  # the word belongs to another entry, so the list cannot take it
        if choice is None and ask:
            choice = ask_conflict(c, shown)
        if choice == "terms":
            to_glossary[c.key] = c.mine
        elif choice == "glossary":
            to_list[c.key] = c.theirs
        else:
            left.append(c)
    done_list: list[str] = []
    for key, t in to_list.items():
        try:
            done_list.append(apply_to_list(data, key, t, settled))
            if t is not None:
                new_base[key] = t
        except ValueError as exc:
            left.append(Change(key, mine.get(key), t, str(exc)))
    entries = list(theirs_list)
    done_glossary: list[str] = []
    for key, m in to_glossary.items():
        at = next((i for i, g in enumerate(entries) if g["term"].lower() == key), None)
        if m is None:
            entries.pop(at)
            done_glossary.append(f"removed {theirs[key]['term']}")
            continue
        if at is None:
            place(entries, m, settings["order"])
            done_glossary.append(f"added {m['term']}")
        else:
            entries[at] = {**entries[at], **m}
            done_glossary.append(f"updated {m['term']}")
        new_base[key] = m
    for c in left:  # an unsettled term keeps the base it had
        if c.key in base:
            new_base[c.key] = base[c.key]
    written = write_glossary(text, settings, entries)
    if written != text:
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full + ".tmp", "w", encoding="utf-8") as f:
            f.write(written)
        os.replace(full + ".tmp", full)
    if not configured:
        data["other"]["glossary"] = dict(settings)
    data["base"] = new_base
    save(root, data)
    pointed = point_agents_at_glossary(root, shown) if text is None else []
    if not quiet:
        if done_glossary:
            print(f"{shown}: " + "; ".join(done_glossary))
        if done_list:
            print(f"{TERMS_FILE}: " + "; ".join(done_list))
        for line in pointed:
            print(line)
        if not done_glossary and not done_list and not left:
            print(f"{shown} and {TERMS_FILE} agree")
    if not quiet:
        for c in left:
            print(f"conflict on '{conflict_term(c)}': {c.why}")
            print(conflict_sides(c, shown))
        if any(c.retired_for for c in left):
            print(f"remove a retired word from {shown}: terms glossary sync --take terms TERM")
        if any(not c.retired_for for c in left):
            print("keep one side: terms glossary sync --take terms|glossary [TERM]")
    return left


def read_text(path: str) -> str | None:
    try:
        with open(path, encoding="utf-8") as f:
            return f.read()
    except OSError:
        return None


def append_block(path: str, current: str | None, block: str) -> None:
    """Append BLOCK to the file at PATH (CURRENT its text, None when new), a blank line
    before it."""
    head = "" if not current else current.rstrip("\n") + "\n\n"
    with open(path + ".tmp", "w", encoding="utf-8") as f:
        f.write(head + block)
    os.replace(path + ".tmp", path)


def point_agents_at_glossary(root: str, glossary: str) -> list[str]:
    """When the project first has a glossary terms keeps (sync creates it, or analyze
    adopts one), make agent sessions without terms see it: the project's CLAUDE.md
    imports it (CLAUDE.md made when the project has none, the import added when neither
    CLAUDE.md nor .claude/CLAUDE.md has it), and an existing AGENTS.md, which cannot
    import, gets a line pointing at it. GLOSSARY is its path in the project. Later
    syncs never call this, so an import someone took out stays out. Returns what it did."""
    done = []
    imported = re.compile(r"(?:^|\s)@(?:\.{1,2}/)*" + re.escape(glossary) + r"(?!\S)", re.M)
    claude = os.path.join(root, "CLAUDE.md")
    dotted = os.path.join(root, ".claude", "CLAUDE.md")
    texts = {p: read_text(p) for p in (claude, dotted)}
    if not any(t is not None and imported.search(t) for t in texts.values()):
        # The root file when there is one or neither is; .claude/CLAUDE.md when only it is.
        path = dotted if texts[claude] is None and texts[dotted] is not None else claude
        prefix = "../" if path == dotted else ""
        append_block(path, texts[path],
                     f"The project's terms, one name for each idea: use them in code, docs and "
                     f"replies. To change one, edit {glossary}.\n\n@{prefix}{glossary}\n")
        done.append(f"{os.path.relpath(path, root)} now imports {glossary}")
    agents = os.path.join(root, "AGENTS.md")
    text = read_text(agents)
    if text is not None and glossary not in text:
        append_block(agents, text,
                     f"The project's terms, one name for each idea, are defined in {glossary}: "
                     f"use them in code, docs and replies, and edit that file to change one.\n")
        done.append(f"AGENTS.md now points to {glossary}")
    return done


def refresh_glossary(root: str, data: Terms) -> None:
    """After an entry changed: sync a glossary synced before, quietly. A conflict or a
    glossary that no longer fits only warns, so the change to the list goes through."""
    if data.get("base") is None:
        return
    try:
        for c in glossary_sync(root, data, quiet=True):
            print(f"conflict on '{conflict_term(c)}': {c.why}", file=sys.stderr)
    except SystemExit as stop:
        print(f"{stop.code}".splitlines()[0], file=sys.stderr)


# --- glossary analyze ---------------------------------------------------------------
#
# The one step that uses a model: Claude reads a team's glossary and writes the settings
# that read it (headless with `claude -p` from a shell; inside Claude Code the session
# writes them and passes them with --settings). Code trusts them only when they read the
# file and write it back unchanged, and the user confirms them before they are saved.

ANALYZE_MODEL = "sonnet"
ANALYZE_TRIES = 3
SETTING_KEYS = ("entry", "between", "after", "before")
NO_ENTRIES = {key: GLOSSARY_DEFAULTS[key] for key in SETTING_KEYS}  # for a glossary with none yet

SETTINGS_GUIDE = r"""Settings say how the glossary's entries are written, so a program can read every
entry and write it back byte for byte. They are a JSON object:

- "entry": a template for one entry. Fixed text with fields: {term} (the name, on one
  line), {idea} (everything else the entry says: the definition, other columns,
  notes; it may span lines) and {retired|SEP} (words the team says not to use, joined
  by SEP, e.g. {retired|, }). A part in [...] is left out when a field in it is
  empty: use it for what only some entries have. \[ \] \{ \} \\ are a literal
  bracket, brace and backslash (in JSON, write each backslash twice). {term} is
  required, outside any [...]; each field appears at most once.
- "between": the exact text between one entry and the next: "\n\n" for a blank
  line, "\n" for table rows or list items.
- "after": a whole line, copied exactly, that the entries follow, such as a table's
  |---|---| row or the heading of their section; "" when not needed.
- "before": a whole line, copied exactly, that ends the entries, such as the next
  section's heading; "" when not needed.

How the program reads the file: the entries are the text after the "after" line (or
the start of the file) and before the "before" line (or the end). When the template
starts with fixed text, an entry starts at each line beginning with the first line of
that text; otherwise entries are split by "between". Text before the first entry and
after the last belongs to the file and is kept as it is; with no "before", the last
entry ends at the last line the template still reads. So "after" and "before" are
needed only when the text around the entries would read as entries too. Every entry
must render back exactly: whitespace, punctuation and markup are fixed text in the
template.

Write one template for all the entries, not for one of them. If entries hold more than
a term and its definition (other columns, examples, owners), keep that inside {idea}.
If the file is not a glossary at all (a ticket or a design note about one, say), answer
{"not_a_glossary": "<why, one sentence>"} instead.
If the file has no entries yet, answer with the default settings, a ## section per term
after the file's own text:
""" + json.dumps({key: GLOSSARY_DEFAULTS[key] for key in ("entry", "between", "after", "before")})


def parse_settings(text: str) -> dict:
    """The settings in TEXT, a JSON object, perhaps in a ``` fence among other words;
    raises TemplateError when there are none or they are malformed."""
    start, end = text.find("{"), text.rfind("}")
    try:
        given = json.loads(text[start:end + 1]) if 0 <= start < end else None
    except json.JSONDecodeError as exc:
        raise TemplateError(f"the settings are not valid JSON: {exc}") from None
    if not isinstance(given, dict):
        raise TemplateError("no settings: expected a JSON object with \"entry\"")
    if isinstance(given.get("not_a_glossary"), str):
        return {"not_a_glossary": given["not_a_glossary"]}
    unknown = sorted(set(given) - set(SETTING_KEYS) - {"path", "order"})
    if unknown:
        raise TemplateError(f"unknown settings: {', '.join(unknown)}")
    if not isinstance(given.get("entry"), str):
        raise TemplateError("the settings need \"entry\", the template for one entry")
    for key in SETTING_KEYS:
        if not isinstance(given.get(key, ""), str):
            raise TemplateError(f"\"{key}\" must be a string")
    return {key: given.get(key, GLOSSARY_DEFAULTS[key] if key in ("between",) else "")
            for key in SETTING_KEYS}


def try_settings(text: str, settings: dict) -> tuple[list[dict], list[tuple[int, str]]]:
    """The entries SETTINGS read from TEXT, and the problems that keep them from being
    trusted (none when they read the file and write it back unchanged)."""
    try:
        Template(settings["entry"])
    except TemplateError as exc:
        return [], [(0, f"the template: {exc}")]
    problems = round_trip(text, settings)
    entries = [] if problems else read_glossary(text, settings)[0]
    if not problems and not entries and settings != NO_ENTRIES:
        problems = [(0, "these settings read no entries; for a file with none, give the default settings")]
    return entries, problems


def show_problems(shown: str, problems: list[tuple[int, str]]) -> str:
    return "\n".join(f"  {shown}:{line}: {why}" if line else f"  {why}" for line, why in problems)


def ask_model(shown: str, text: str, tried: list[tuple[dict, str]]) -> str:
    """Claude's settings for the glossary TEXT, after the TRIED ones (settings and what
    was wrong with them)."""
    prompt = [f"A team keeps its glossary in {shown}. Write the settings for it.\n\n{SETTINGS_GUIDE}\n",
              f"The file, between the markers:\n<<<FILE\n{text}FILE>>>\n"]
    for settings, why in tried:
        prompt.append(f"These settings were tried:\n{json.dumps(settings, ensure_ascii=False)}\n"
                      f"and did not work:\n{why}\n")
    prompt.append("Answer with the JSON object only.")
    command = ["claude", "-p", "--model", ANALYZE_MODEL, "--tools", "", "--no-session-persistence",
               "--setting-sources", "", "--strict-mcp-config"]
    try:
        done = subprocess.run(command, input="\n".join(prompt), capture_output=True, text=True, timeout=300)
    except FileNotFoundError:
        sys.exit("terms: glossary analyze needs Claude Code's `claude` command, which was not found")
    except subprocess.TimeoutExpired:
        sys.exit("terms: claude -p did not answer within 5 minutes")
    if done.returncode:
        sys.exit(f"terms: claude -p failed: {(done.stderr or done.stdout).strip()[-500:]}")
    return done.stdout


def show_reading(shown: str, settings: dict, entries: list[dict]) -> str:
    lines = [f"{shown}: these settings read {len(entries) or 'no'} "
             f"entr{'y' if len(entries) == 1 else 'ies'} and write the file back unchanged"]
    for key in (*SETTING_KEYS, "order"):
        if settings[key] or key in ("entry", "between"):
            value = settings[key] if key == "order" else json.dumps(settings[key], ensure_ascii=False)
            lines.append(f"  {key + ':':9}{value}")
    if not entries:
        lines.append("  No entries yet: a ## section per settled term goes after the file's own text.")
    for e in entries:
        not_ = f"  (Not: {', '.join(e['retired'])})" if e["retired"] else ""
        lines.append(f"  - {e['term']}: {clip(' '.join(e['idea'].split()), 70)}{not_}")
    return "\n".join(lines)


def glossary_analyze(root: str, data: Terms, path: str | None = None, given: str | None = None,
                     yes: bool = False) -> int:
    """Learn how the glossary at PATH (the settings' path by default) is written and save
    the settings once they fit and are confirmed. GIVEN is settings JSON written in a
    Claude Code session; without it, claude -p writes them. Returns the exit status."""
    current = glossary_settings(data)
    configured = "glossary" in data["other"]
    shown = path or current["path"]
    try:
        with open(os.path.join(root, shown), encoding="utf-8") as f:
            text = f.read()
    except FileNotFoundError:
        text = None
    except OSError as exc:
        sys.exit(f"terms: cannot read {shown}: {exc.strerror}")
    if text is None:
        data["other"]["glossary"] = {**GLOSSARY_DEFAULTS, "path": shown}
        save(root, data)
        print(f"{shown} does not exist yet: it takes the default form, a ## section per settled term.\n"
              "terms glossary sync writes it.")
        return 0
    if given is None and configured and shown == current["path"]:
        entries, problems = try_settings(text, current)
        if not problems:
            print(f"{shown} already fits the glossary settings ({len(entries)} entries); "
                  "nothing to learn. terms glossary sync keeps it in step.")
            return 0
    if given is None and os.environ.get("CLAUDECODE"):
        print(f"Inside Claude Code the session writes the settings. Read {shown}, write its settings "
              f"as below, and check them with:\n  terms glossary analyze {shown} --settings - <<'EOF'\n"
              f"  {{...}}\n  EOF\nIt shows what they read, or the lines that do not fit; revise until "
              f"they fit, show the user, and save with --yes added.\n\n{SETTINGS_GUIDE}")
        return 0
    tried: list[tuple[dict, str]] = []
    for _attempt in range(1 if given is not None else ANALYZE_TRIES):
        answer = given if given is not None else ask_model(shown, text, tried)
        try:
            settings = parse_settings(answer)
        except TemplateError as exc:
            if given is not None:
                sys.exit(f"terms: {exc}")
            tried.append(({"answer": answer.strip()[:300]}, str(exc)))
            continue
        if "not_a_glossary" in settings:
            print(f"terms: {shown} does not look like a glossary: {settings['not_a_glossary']}\n"
                  "Nothing was saved. Give the glossary's path: terms glossary analyze PATH", file=sys.stderr)
            return 1
        entries, problems = try_settings(text, settings)
        if not problems:
            break
        tried.append((settings, show_problems(shown, problems)))
        if given is not None:
            print(f"terms: these settings do not fit {shown}:\n{tried[-1][1]}", file=sys.stderr)
            return 1
    else:
        print(f"terms: no settings that fit {shown} after {ANALYZE_TRIES} tries; the last ones:\n"
              f"  {json.dumps(tried[-1][0], ensure_ascii=False)}\n{tried[-1][1]}", file=sys.stderr)
        return 1
    terms_in_order = [e["term"].lower() for e in entries]
    settings = {"path": shown, **settings,
                "order": "term" if terms_in_order == sorted(terms_in_order) else "end"}
    print(show_reading(shown, settings, entries))
    if not yes:
        if not sys.stdin.isatty() or given is not None:
            print("Not saved. To save them, run it again with --yes.")
            return 0
        if ask_line(f"Save them to {FILE}? [y/N] ") not in ("y", "yes"):
            print("Not saved.")
            return 0
    data["other"]["glossary"] = settings
    save(root, data)
    print(f"Saved to {FILE}.")
    if not configured or shown != current["path"]:  # adopted, not a style relearned
        for line in point_agents_at_glossary(root, shown):
            print(line)
    print("Next: terms glossary sync")
    return 0


# --- origin: the message a term was coined in ------------------------------------------
# ADR 20261217-192308: a term's origin is the newest user message when `terms propose`
# runs, by session id + message id. ADR 20261217-192317: its gist quotes that message,
# after Claude's last sentence before it when short. `dec` keeps the same code.

SESSION_ID = re.compile(r"[A-Za-z0-9._-]+")
SHORT_GIST = 40  # a message shorter than this ("agree") gets Claude's sentence before it
GIST_LENGTH = 200


def transcript_file(session: str) -> str | None:
    """The transcript Claude Code keeps for SESSION, under any project's folder."""
    if not SESSION_ID.fullmatch(session):
        return None
    found = glob.glob(os.path.join(claude_dir(), "projects", "*", session + ".jsonl"))
    return max(found, key=os.path.getmtime) if found else None


def last_sentence(text: str) -> str:
    """The last sentence of Claude's text, without code fences or bold marks."""
    flat = " ".join(re.sub(r"```.*?```", " ", text, flags=re.S).replace("**", "").split())
    sentences = [s for s in re.split(r"(?<=[.?!:])\s+", flat) if s.strip()]
    found = sentences.pop() if sentences else ""
    # A tail with no words, such as "(#1)", belongs to the sentence before it.
    while sentences and not re.search(r"[^\W\d_]{2}", found):
        found = f"{sentences.pop()} {found}"
    return found if len(found) <= 160 else "…" + found[-159:]


def origin_here(session: str) -> dict[str, str] | None:
    """{session, message, gist} for the newest message the user wrote in SESSION's
    transcript; the gist quotes it, after Claude's last sentence before it when it is
    short. None when the transcript cannot be read."""
    path = transcript_file(session)
    if not path:
        return None
    try:
        with open(path, encoding="utf-8") as f:
            lines = f.readlines()
    except OSError:
        return None
    found: tuple[dict, str] | None = None
    for line in reversed(lines):
        try:
            item = json.loads(line)
        except ValueError:
            continue
        if not isinstance(item, dict) or item.get("isSidechain"):
            continue
        if found is None:
            said = user_message(item)
            if said is not None and item.get("uuid"):
                found = (item, " ".join(said.split()))
                if len(found[1]) >= SHORT_GIST:
                    break
            continue
        content = item.get("message", {}).get("content")
        if item.get("type") == "assistant" and isinstance(content, list):
            texts = [b.get("text", "") for b in content if isinstance(b, dict) and b.get("type") == "text"]
            if any(t.strip() for t in texts):
                sentence = last_sentence("\n".join(texts))
                if sentence:
                    found = (found[0], f"{sentence} → {found[1]}")
                break
        elif user_message(item) is not None:
            break
    if found is None:
        return None
    item, gist = found
    if len(gist) > GIST_LENGTH:
        gist = gist[: GIST_LENGTH - 1] + "…"
    return {"session": str(item.get("sessionId") or session), "message": str(item["uuid"]), "gist": gist}



# --- hooks --------------------------------------------------------------------------

def transcript_entries(lines: list[str]):
    """Parsed assistant/user entries of the main conversation, newest first."""
    for line in reversed(lines):
        line = line.strip()
        if line:
            item = json.loads(line)
            if item.get("type") in ("assistant", "user") and not item.get("isSidechain"):
                yield item


def text_blocks(item: dict) -> list[str]:
    content = item.get("message", {}).get("content") or []
    return [b["text"] for b in content if b.get("type") == "text"] if isinstance(content, list) else []


def starts_turn(item: dict) -> bool:
    """A user entry that opens a turn: not a tool result, not context injected mid-turn."""
    if item.get("isMeta"):
        return False
    content = item.get("message", {}).get("content")
    if isinstance(content, str):
        return True
    return isinstance(content, list) and not any(b.get("type") == "tool_result" for b in content)


def read_transcript(path: str) -> list[str]:
    """The transcript lines, once the final assistant text has landed (the Stop hook can
    start a moment before it is flushed); waits up to about a second."""
    lines: list[str] = []
    for _ in range(TAIL_WAIT_TRIES):
        with open(path, encoding="utf-8") as f:
            lines = f.readlines()
        tail = next(transcript_entries(lines), None)
        if tail is not None and tail["type"] == "assistant" and text_blocks(tail):
            break
        time.sleep(TAIL_WAIT_SECONDS)
    return lines


def last_reply(lines: list[str]) -> str:
    """Assistant text of the turn that just ended, in order."""
    texts: list[str] = []
    for item in transcript_entries(lines):
        if item["type"] == "user" and starts_turn(item):
            break
        if item["type"] == "assistant":
            texts = text_blocks(item) + texts
    return "\n".join(texts)


def session_cwd(lines: list[str]) -> str | None:
    """The directory the session started in; the payload cwd follows the shell's cd."""
    for line in lines:
        if '"cwd"' in line:
            cwd = json.loads(line).get("cwd")
            if cwd:
                return cwd
    return None


def hook_session_start(payload: dict) -> None:
    root = project_root(payload.get("cwd") or os.getcwd())
    rule_path = os.path.join(os.path.dirname(os.path.dirname(os.path.realpath(__file__))), "rule.md")
    with open(rule_path, encoding="utf-8") as f:
        rule = f.read()
    context = rule.rstrip("\n") + "\n\n" + term_list(load(root), os.path.basename(root)) + "\n"
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "SessionStart",
                                             "additionalContext": context}}))


def hook_stop(payload: dict) -> None:
    """Block a reply that used retired words, once: the continuation it asks for runs with
    stop_hook_active set and is let through."""
    transcript = payload.get("transcript_path")
    if payload.get("stop_hook_active") or not transcript or not os.path.isfile(transcript):
        return
    lines = read_transcript(transcript)
    root = project_root(session_cwd(lines) or payload.get("cwd") or os.getcwd())
    if not os.path.exists(terms_path(root)):
        return
    data = load(root)
    hits = find_retired(data, last_reply(lines))
    if not hits:
        return
    session = str(payload.get("session_id") or "")
    found: dict[tuple[str, str], int] = {}
    for hit in hits:
        add_sighting(hit.entry, hit.word, REPLY, session)
        key = (hit.matched.lower(), hit.entry["term"])
        found[key] = found.get(key, 0) + 1
    save(root, data)
    listed = "; ".join(f"'{m}' -> '{t}'" + (f" ({k}x)" if k > 1 else "") for (m, t), k in found.items())
    reason = (f"terms: this reply used retired words: {listed}. Restate only the affected "
              "sentences with the settled terms, briefly; do not repeat the whole reply. "
              "A word mentioned as a word goes in inline code, other people's wording in a > quote.")
    print(json.dumps({"decision": "block", "reason": reason}))


def hook(kind: str) -> None:
    """Run a hook; a hook never fails the session or the turn."""
    try:
        payload = json.loads(sys.stdin.read() or "{}")
        if kind == "session-start":
            hook_session_start(payload)
        elif kind == "stop":
            hook_stop(payload)
    except Exception as exc:  # a hook must never break the session
        print(f"terms hook {kind}: {exc}", file=sys.stderr)


# --- commands -----------------------------------------------------------------------

def main(argv: list[str]) -> None:
    args = sys.stdin.read().split() if argv == ["--stdin"] else list(argv)
    start = None
    while args[:1] == ["-d"]:
        if len(args) < 2 or not os.path.isdir(args[1]):
            sys.exit(f"terms: -d needs a directory{': ' + args[1] if len(args) > 1 else ''}")
        start, args = args[1], args[2:]
    cmd, rest = (args[0], args[1:]) if args else ("list", [])
    if cmd in ("-h", "--help", "help"):
        print(__doc__.strip())
        return
    if cmd == "statusline":
        statusline(rest, start)
        return
    if cmd == "hook":
        hook(rest[0] if rest else "")
        return
    if cmd == "comments":
        comments_command(rest, "terms")
        return
    root = project_root(start or os.getcwd())
    data = load(root)
    if data["changed"] and os.path.exists(terms_path(root)):
        save(root, data)
    if cmd in ("list", "-l", "scan", "sync"):
        colour = not os.environ.get("NO_COLOR") and sys.stdout.isatty()
        print(os.path.basename(root))
        print(table(data, shutil.get_terminal_size((100, 24)).columns, colour))
        if cmd in ("scan", "sync"):
            print(SCAN_HINT)
        return
    if cmd == "share":
        print(share(root, data))
        return
    if cmd == "glossary":
        if rest[:1] == ["analyze"]:
            path, given, yes, opts = None, None, False, rest[1:]
            while opts:
                if opts[0] == "--yes":
                    yes, opts = True, opts[1:]
                elif opts[0] == "--settings" and len(opts) > 1:
                    source = opts[1]
                    try:
                        with open(0 if source == "-" else source, encoding="utf-8") as f:
                            given = f.read()
                    except OSError as exc:
                        sys.exit(f"terms: cannot read {source}: {exc.strerror}")
                    opts = opts[2:]
                elif path is None and not opts[0].startswith("-"):
                    path = os.path.relpath(os.path.abspath(opts[0]), root)
                    if path.split(os.sep)[0] == os.pardir:
                        sys.exit(f"terms: {opts[0]} is outside the project {root}")
                    opts = opts[1:]
                else:
                    sys.exit(f"terms: {GLOSSARY_USAGE}")
            sys.exit(glossary_analyze(root, data, path, given, yes))
        if rest[:1] != ["sync"]:
            sys.exit(f"terms: {GLOSSARY_USAGE}")
        take, only = None, None
        if rest[1:2] == ["--take"]:
            if rest[2:3] not in (["terms"], ["glossary"]):
                sys.exit("terms: --take terms or --take glossary")
            take, only = rest[2], " ".join(rest[3:]) or None
        elif len(rest) > 1:
            sys.exit(f"terms: {GLOSSARY_USAGE}")
        left = glossary_sync(root, data, take, only, ask=take is None and sys.stdin.isatty())
        sys.exit(1 if left else 0)
    if cmd == "index":
        if rest:
            sys.exit("terms: index takes no arguments")
        index, read = places_core.update(root)
        places = len(places_core.file_places(index, "terms"))
        markdown = sum(is_markdown(p) for p in index["files"])
        print(f"{INDEX_FILE}: {markdown} Markdown and {len(index['files']) - markdown} code files ({read} read), "
              f"{places} places of the words of {len(indexed(load(root)))} entries")
        if index["sessions"]:
            talk = len(places_core.talk_places(index, "terms"))
            print(f"and {len(index['sessions'])} conversations ({index['transcripts']['read']} read), {talk} places")
        if places_core.guessed_text(index, "terms"):
            print(places_core.guessed_text(index, "terms"))
        return
    if cmd == "where":
        if not rest:
            sys.exit("terms: where needs an entry number, a term or a word")
        index, _ = places_core.update(root)
        print(where_text(load(root), index, " ".join(rest)))
        return
    if cmd == "language":
        if len(rest) < 2:
            sys.exit("terms: language PATTERN NAME (as in .gitattributes: terms language '*.fs' F#)")
        try:
            print(set_language(root, rest[0], " ".join(rest[1:])))
        except Refused as no:
            sys.exit(f"terms: {no}")
        return
    if cmd == "count":
        print(counts(data["entries"])["open"])
        return
    if cmd == "path":
        print(terms_path(root))
        return
    if cmd == "check":
        record_hits = rest[:1] != ["-n"]
        paths = rest if record_hits else rest[1:]
        if not paths:
            sys.exit("terms: check needs files, or - for stdin")
        hits = check(root, data, paths, record_hits)
        if hits and record_hits:
            save(root, data)
        sys.exit(1 if hits else 0)
    n = number(cmd)
    if cmd == "n":
        e = next_open(data)
        if e is None:
            print("no open entries")
            return
        n = e["id"]
    if n is not None:
        e = entry(data, n)
        if not rest:
            print(show(e, root, data))
            return
        if e["status"] != "open":
            sys.exit(f"terms: T{n} is {e['status']}: terms reopen {n} first")
        settle(data, e, " ".join(rest))
        save(root, data)
        refresh_glossary(root, data)
        retired = ", ".join(retired_words(e)) or "none"
        print(f"T{n} settled: {e['term']} (retired: {retired})")
        # A retired single word ("sync") is flagged in its everyday sense too.
        broad = [w for w in retired_words(e) if " " not in w]
        if broad:
            print(f"warning: T{n} retires single words ({', '.join(broad)}), flagged "
                  f"wherever they appear in prose; to narrow one to a phrase: terms alias "
                  f"{n} -w PHRASE, and once that succeeds, terms unalias {n} -w WORD")
        if cmd == "n":
            following = next_open(data)
            print("\n" + (show(following) if following else "no open entries left"))
        return
    if cmd == "propose":
        idea, words, rec = parse_words(rest)
        if not idea or not words:
            sys.exit("terms: propose needs the idea and its words: "
                     "terms propose IDEA... -w WORD... -w WORD... -r REC...")
        e = {"id": data["next_id"], "status": "open", "idea": idea, "rec": rec, "term": "",
             "words": {}, "created": now(), "settled": ""}
        found = origin_here(os.environ.get(SESSION_ENV, ""))
        if found:
            e["origin"] = found
        add_words(root, data, e, words)
        data["entries"].append(e)
        data["next_id"] += 1
        save(root, data)
        refresh_glossary(root, data)
        print(f"T{e['id']} proposed: {rec or idea}")
        return
    if cmd == "alias":
        ref, words, _ = parse_words(rest)
        if not ref or not words:
            sys.exit("terms: alias needs an entry and words: terms alias N|TERM -w WORD... [@ WHERE...]")
        e = resolve(data, ref)
        add_words(root, data, e, words)
        save(root, data)
        refresh_glossary(root, data)
        print(f"T{e['id']} words: {', '.join(e['words'])}")
        return
    if cmd == "unalias":
        ref, words, _ = parse_words(rest)
        if not ref or not words or any(FLAGS.get(tok) in ("rec", "where") for tok in rest):
            sys.exit("terms: unalias needs an entry and words: terms unalias N|TERM -w WORD...")
        e = resolve(data, ref)
        remove_words(e, [w for w, _ in words])
        save(root, data)
        refresh_glossary(root, data)
        print(f"T{e['id']} words: {', '.join(e['words'])}")
        return
    if cmd == "seen":
        word, wheres = rest, []
        if "@" in rest:
            i = rest.index("@")
            word, wheres = rest[:i], rest[i + 1:]
        text = " ".join(word)
        found = known_word(data, text)
        if found is None:
            sys.exit(f"terms: '{text}' is not a known word: terms propose or terms alias")
        e, known = found
        for where in wheres or [CONVERSATION]:
            add_sighting(e, known, stored_place(root, where), os.environ.get(SESSION_ENV, ""))
        save(root, data)
        print(f"T{e['id']} '{known}': {len(e['words'][known])} sightings")
        return
    if cmd == "rename":
        n = number(rest[0]) if rest else None
        if n is None or len(rest) < 2:
            sys.exit("terms: rename needs an entry number and the new term: terms rename N TERM...")
        e = entry(data, n)
        old = rename(data, e, " ".join(rest[1:]))
        save(root, data)
        refresh_glossary(root, data)
        retired = ", ".join(retired_words(e)) or "none"
        print(f"T{n} renamed: {old} is now {e['term']} (retired: {retired})")
        return
    if cmd == "show":
        if not rest:
            sys.exit("terms: show needs an entry number or a term")
        print(show(resolve(data, " ".join(rest)), root, data))
        return
    if cmd in ("rec", "edit", "rm", "reopen"):
        n = number(rest[0]) if rest else None
        if n is None:
            sys.exit(f"terms: {cmd} needs an entry number")
        e = entry(data, n)
        if cmd in ("rm", "reopen") and rest[1:2] == ["@"]:
            place, given = rest[2:], None
            if place[-2:] == ["--text", "-"]:
                place, given = place[:-2], sys.stdin.read()
            near_word = ""
            if cmd == "rm" and "-w" in place:
                at = place.index("-w")
                place, near_word = place[:at], " ".join(place[at + 1:])
                if not near_word:
                    sys.exit(f"terms: rm {n} @ PLACE -w needs the text at that place")
            where = " ".join(place)
            if not where:
                sys.exit(f"terms: {cmd} {n} @ needs PATH:LINE")
            if cmd == "rm":
                message = mark_place(root, data, e, where, given, near_word)
            else:
                message = unmark_place(root, data, e, where, given)
            save(root, data)
            print(message)
            return
        text = " ".join(rest[1:])
        if cmd == "rec":
            e["rec"], message = text, f"T{n} rec: {text}"
        elif cmd == "edit":
            if not text:
                sys.exit("terms: edit needs the new idea")
            e["idea"], message = text, f"T{n} idea: {text}"
        elif cmd == "rm":
            e["status"], message = "dismissed", f"T{n} dismissed"
        else:
            if e["status"] == "settled":
                e["rec"] = e["term"]
            e.update(status="open", term="", settled="")
            message = f"T{n} open again"
        save(root, data)
        refresh_glossary(root, data)
        print(message)
        return
    sys.exit(f"terms: unknown command '{cmd}' (terms -h for usage)")

