"""dec: a ledger of the decisions Claude puts to you and what was agreed, per session.

A decision has a number, a status, its text, a concise recommendation, and the
answer: what was actually agreed, in as many words as it takes. Agreements come in
free form, so there is no options field. A decision is open; you decide it, and it
is decided; you promote it to an ADR in docs/decisions/, and it is promoted, after
which it is not changed.

Each Claude Code session has its own ledger, stored in the project as
.claude/decisions/<session id>.json. The project is the main checkout of the git
repository containing the current directory (subdirectories and worktrees share it);
outside git it is the directory itself. Inside Claude Code the session comes from
CLAUDE_CODE_SESSION_ID; from another pane, dec uses the project's most recently
changed ledger unless -s picks one. `dec sessions` lists them.

usage: dec [-d DIR] [-s SESSION] [COMMAND]
  dec                       list decisions: open first, then decided
  dec N                     show decision N in full
  dec N ANSWER...           record the answer and mark N decided
  dec n                     show the next open decision (the oldest)
  dec n ANSWER...           settle it, then show the one after
  dec add TEXT... [-r REC...] [-a ANSWER...]
                            add a decision; with -a it is decided at once
  dec rec N TEXT...         set the recommendation
  dec edit N TEXT...        rewrite the decision text
  dec reopen N              mark N open again (the answer stays until overwritten)
  dec rm N                  delete N; numbers are never reused
  dec count                 print the number of open decisions
  dec path                  print the ledger file
  dec sessions              list the project's ledgers: session, age, counts
  dec statusline [CMD...]   read Claude Code's status-line JSON on stdin and print
                            "dec:N" for its session; with CMD, run it on the same
                            JSON and append "dec:N" to the first line it prints
  dec promote N -t TITLE... [--topic TOPIC] [--replaces ID]
                            promote decided N to an ADR: a file in
                            docs/decisions/ (the decision and its reasons on
                            stdin, else its answer); mark the one it replaces,
                            rewrite INDEX.md, and import it in CLAUDE.md (and
                            point an existing AGENTS.md at it) where they do not
                            yet; without -t, show what it needs
  dec promote N --amends ID promote decided N as an amendment of ADR ID, appended
                            to its file under `## Amended DATE` (what changes and
                            why on stdin, else the answer), for a change that
                            leaves the ADR's title true
  dec sync                  list, then remind that /dec sync inside Claude Code
                            files the decisions from the conversation
  dec index                 write docs/decisions/INDEX.md from the lasting
                            decisions in that folder, one file each
  dec index --check         write nothing; fail if INDEX.md is out of date or two
                            files share an id (for CI)
  dec hook session-start    read Claude Code's SessionStart payload on stdin and
                            print the instruction to inject: rule.md, and
                            adr-rule.md when the checkout has ADRs
  dec -d DIR ...            use the project containing DIR instead of $PWD
  dec -s SESSION ...        use that session's ledger (a unique prefix is enough)
  dec --stdin               read the arguments from stdin, split on whitespace, so
                            the text skips the shell (how /dec passes them); errors
                            print and it exits 0, so /dec relays them
Lasting decisions are the project's record, apart from the ledgers: one Markdown
file each in docs/decisions/ of the current checkout, named by its id (the UTC
creation time, 20261106-163402) and a slug. Front matter is optional: id, status
(active, or replaced by ID), date, topic, origin (the session and the message a
decision was settled in, which dec records from the transcript) and its gist; the
title is the first heading.
INDEX.md lists the active ones by topic, then the replaced ones.

Free text needs no quotes: `dec 3 we keep the cache` records "we keep the cache".
"""
from __future__ import annotations

import contextlib
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import time
from typing import Any

SESSION_ENV = "CLAUDE_CODE_SESSION_ID"
SESSION_ID = re.compile(r"[A-Za-z0-9._-]+")
FLAGS = {"-r": "rec", "--rec": "rec", "-a": "answer", "--answer": "answer"}
YELLOW, DIM, RESET = "\033[33m", "\033[2m", "\033[0m"
EMPTY = "no decisions yet: dec add TEXT... -r REC..."
ADD_HINT = "dec: add needs the decision text: dec add TEXT... [-r REC...] [-a ANSWER...]"
SYNC_HINT = "sync runs inside Claude Code: /dec sync files the decisions from the conversation"

Decision = dict[str, Any]  # one row: id, text, rec, answer, status, created, decided
Ledger = dict[str, Any]  # {"project": root, "session": id, "next_id": int, "decisions": [...]}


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
    and worktrees share one ledger directory; START itself outside git."""
    common = rev_parse(start, "--path-format=absolute", "--git-common-dir")
    if common and os.path.basename(common) == ".git":
        return os.path.dirname(common)
    return rev_parse(start, "--show-toplevel") or os.path.realpath(start)


def ledger_path(root: str, session: str) -> str:
    return os.path.join(root, ".claude", "decisions", session + ".json")


def sessions(root: str) -> list[str]:
    """Session ids with a ledger in the project, most recently changed first."""
    files = glob.glob(ledger_path(root, "*"))
    files.sort(key=os.path.getmtime, reverse=True)
    return [os.path.basename(f)[:-len(".json")] for f in files]


def pick_session(root: str, prefix: str) -> str:
    """The one existing ledger whose session id starts with PREFIX, or exit."""
    matches = [s for s in sessions(root) if s.startswith(prefix)]
    if len(matches) != 1:
        sys.exit(f"dec: session '{prefix}' is {'ambiguous' if matches else 'unknown'} here")
    return matches[0]


def current_session(root: str, chosen: str | None, hinted: str = "") -> str | None:
    """CHOSEN (-s: a unique prefix of an existing ledger), else HINTED (the session a
    status-line payload names), else the session Claude Code runs dec in, else the
    project's most recently changed ledger, else None."""
    if chosen:
        return pick_session(root, chosen)
    for sid in (hinted, os.environ.get(SESSION_ENV, "")):
        if SESSION_ID.fullmatch(sid):
            return sid
    known = sessions(root)
    return known[0] if known else None


def load(root: str, session: str) -> Ledger:
    try:
        with open(ledger_path(root, session), encoding="utf-8") as f:
            data = json.load(f)
        for d in data.get("decisions", []):
            # Rows promoted before `promoted` was a status have `decided` and the ADR id.
            if d.get("adr") and d.get("status") == "decided":
                d["status"] = "promoted"
        return data
    except FileNotFoundError:
        return {"project": root, "session": session, "next_id": 1, "decisions": []}
    except ValueError as exc:
        sys.exit(f"dec: cannot read {ledger_path(root, session)}: {exc}")


def save(root: str, session: str, data: Ledger) -> None:
    path = ledger_path(root, session)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + ".tmp", "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")
    os.replace(path + ".tmp", path)


def now() -> str:
    return time.strftime("%Y-%m-%d %H:%M")


def age(seconds: float) -> str:
    for unit, size in (("d", 86400), ("h", 3600), ("m", 60)):
        if seconds >= size:
            return f"{int(seconds // size)}{unit}"
    return f"{int(seconds)}s"


def decision(data: Ledger, n: int) -> Decision:
    """The decision numbered N; exits with an error when there is none."""
    for d in data["decisions"]:
        if d["id"] == n:
            return d
    sys.exit(f"dec: no decision #{n}")


def number(token: str) -> int | None:
    """The decision number an argument names, or None."""
    return int(token) if token.isdigit() else None


def next_open(data: Ledger) -> Decision | None:
    """The oldest open decision: the one to think about next."""
    return next((d for d in data["decisions"] if d["status"] == "open"), None)


def split_flags(tokens: list[str]) -> tuple[str, str, str]:
    """TEXT... [-r REC...] [-a ANSWER...] -> (text, rec, answer); words before the first flag are the text."""
    fields = {"text": [], "rec": [], "answer": []}
    current = "text"
    for tok in tokens:
        if tok in FLAGS:
            current = FLAGS[tok]
        else:
            fields[current].append(tok)
    return " ".join(fields["text"]), " ".join(fields["rec"]), " ".join(fields["answer"])


def add_decision(data: Ledger, text: str, rec: str, answer: str) -> Decision:
    """Append a row under the next number; an answer makes it decided at once."""
    created = now()
    d = {"id": data["next_id"], "text": text, "rec": rec, "answer": answer,
         "status": "decided" if answer else "open", "created": created,
         "decided": created if answer else ""}
    data["decisions"].append(d)
    data["next_id"] += 1
    return d


# --- origin: the message a decision was settled in --------------------------------------
# ADR 20261217-192308: a decision's origin is the newest user message when `dec N`
# settles it, by session id + message id. ADR 20261217-192317: its gist quotes that
# message, after Claude's last sentence before it when short. `terms` keeps the same code.

REMINDER = re.compile(r"<system-reminder>.*?</system-reminder>", re.S)
PANEL_NUMBER = re.compile(r"^\[M\d+\] ")  # the panel sends a message as "[M7] text"
SHORT_GIST = 40  # a message shorter than this ("agree") gets Claude's sentence before it
GIST_LENGTH = 200


def transcript_file(session: str) -> str | None:
    """The transcript Claude Code keeps for SESSION, under any project's folder."""
    if not SESSION_ID.fullmatch(session):
        return None
    base = os.environ.get("CLAUDE_CONFIG_DIR") or os.path.join(os.path.expanduser("~"), ".claude")
    found = glob.glob(os.path.join(base, "projects", "*", session + ".jsonl"))
    return max(found, key=os.path.getmtime) if found else None


def tag(text: str, name: str) -> str | None:
    m = re.search(rf"<{name}>(.*?)</{name}>", text, re.S)
    return m.group(1) if m else None


def user_message(item: dict) -> str | None:
    """What the user wrote in a transcript entry, as the panel shows it: a slash command as
    typed; None for a tool result, injected context, a command's output or a status line."""
    if item.get("type") != "user" or item.get("isMeta") or item.get("isCompactSummary"):
        return None
    content = item.get("message", {}).get("content")
    if isinstance(content, list):
        if any(b.get("type") == "tool_result" for b in content if isinstance(b, dict)):
            return None
        content = "\n".join(b.get("text", "") for b in content if isinstance(b, dict) and b.get("type") == "text")
    if not isinstance(content, str):
        return None
    text = REMINDER.sub("", content).strip()
    if not text or text.startswith(("<task-notification>", "[Request interrupted", "<local-command-", "<bash-std")):
        return None
    name, shell = tag(text, "command-name"), tag(text, "bash-input")
    if shell is not None:
        return f"! {shell.strip()}"
    if name is not None:
        args = (tag(text, "command-args") or "").strip()
        return f"{name.strip()} {args}".strip()
    return PANEL_NUMBER.sub("", text)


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


def origin_session(fallback: str) -> str:
    """The session whose transcript holds the conversation: the one dec runs in, else
    the ledger's (from another pane, or the panel's /dec without a turn)."""
    sid = os.environ.get(SESSION_ENV, "")
    return sid if SESSION_ID.fullmatch(sid) else fallback


def settle(d: Decision, answer: str, session: str) -> None:
    """Mark D decided with ANSWER, and note the message it was settled in."""
    d.update(answer=answer, status="decided", decided=now())
    found = origin_here(origin_session(session))
    if found:
        d["origin"] = found


def counts(decisions: list[Decision]) -> tuple[int, int, int]:
    """(open, decided, promoted)"""
    n_open = sum(d["status"] == "open" for d in decisions)
    n_promoted = sum(d["status"] == "promoted" for d in decisions)
    return n_open, len(decisions) - n_open - n_promoted, n_promoted


def tally(decisions: list[Decision]) -> str:
    """"2 open, 3 decided", with ", 1 promoted" when there are any."""
    n_open, n_decided, n_promoted = counts(decisions)
    return f"{n_open} open, {n_decided} decided" + (f", {n_promoted} promoted" if n_promoted else "")


def ordered(decisions: list[Decision]) -> list[Decision]:
    """Open decisions oldest first, then decided and promoted ones, most recently decided first."""
    open_ = [d for d in decisions if d["status"] == "open"]
    done = [d for d in decisions if d["status"] != "open"]
    done.sort(key=lambda d: (d["decided"], d["id"]), reverse=True)
    return open_ + done


def clip(text: str, width: int) -> str:
    text = " ".join(text.split())
    return text if len(text) <= width else text[: width - 1] + "…"


def table(decisions: list[Decision], width: int, colour: bool) -> str:
    if not decisions:
        return EMPTY
    free = max(width - 19, 30)
    w_dec, w_rec = max(free * 45 // 100, 10), max(free * 20 // 100, 8)
    w_ans = max(free - w_dec - w_rec, 8)
    lines = [f"{'#':>3}  {'status':<8}  {'decision':<{w_dec}}  {'rec':<{w_rec}}  answer"]
    for d in ordered(decisions):
        status = f"{d['status']:<8}"
        if colour and d["status"] == "open":
            status = YELLOW + status + RESET
        lines.append(f"{d['id']:>3}  {status}  {clip(d['text'], w_dec):<{w_dec}}  "
                     f"{clip(d['rec'], w_rec):<{w_rec}}  {clip(d['answer'], w_ans)}".rstrip())
    lines.append(tally(decisions))
    return "\n".join(lines)


def show(d: Decision) -> str:
    state = {"open": "open", "decided": f"decided {d['decided']}",
             "promoted": f"{'amends' if d.get('amends') else 'promoted to'} ADR {d.get('adr', '')} "
                         f"(decided {d['decided']})"}[d["status"]]
    lines = [f"#{d['id']} {state} (added {d['created']})", f"decision: {d['text']}",
             f"rec:      {d['rec']}", f"answer:   {d['answer']}"]
    if d.get("origin"):
        lines.append(f"origin:   session {d['origin']['session'][:8]}: {d['origin'].get('gist', '')}")
    return "\n".join(line.rstrip() for line in lines)


def sessions_listing(root: str, current: str | None) -> str:
    known = sessions(root)
    name = os.path.basename(root)
    if not known:
        return f"no ledgers in {name}"
    lines = [f"{name}: {len(known)} session ledger{'s' if len(known) > 1 else ''}"]
    for sid in known:
        since = age(time.time() - os.path.getmtime(ledger_path(root, sid)))
        mark = "*" if sid == current else " "
        lines.append(f"{mark} {sid[:8]}  {since:>4} ago  {tally(load(root, sid)['decisions'])}")
    return "\n".join(lines)


def statusline(inner: list[str], start: str | None, chosen: str | None) -> None:
    """Print "dec:N" for the session and project of the status-line payload on stdin
    (or of START and CHOSEN); with INNER, run it on the same payload and append the
    segment to its first line."""
    payload = "" if sys.stdin.isatty() else sys.stdin.read()
    try:
        info = json.loads(payload) if payload.strip() else {}
    except ValueError:
        info = {}
    if not isinstance(info, dict):
        info = {}
    if start is None:
        start = (info.get("workspace") or {}).get("project_dir") or info.get("cwd") or os.getcwd()
    root = project_root(start)
    session = current_session(root, chosen, hinted=str(info.get("session_id") or ""))
    n = counts(load(root, session)["decisions"])[0] if session else 0
    segment = f"dec:{n}"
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


DECISIONS_DIR = "docs/decisions"
INDEX_NAME = "INDEX.md"
DECISION_ID = re.compile(r"(\d{8}-\d{6})(?!\d)")
REPLACED = re.compile(r"(?:replaced|superseded)\b", re.I)
FENCE = re.compile(r" {0,3}(`{3,}|~{3,})")


def front_matter(lines: list[str]) -> tuple[dict[str, str], list[str]]:
    """The `key: value` pairs between a file's opening `---` lines, comments and
    quotes dropped, and the lines after them; none when there is no closed block."""
    if not lines or lines[0].strip() != "---":
        return {}, lines
    meta: dict[str, str] = {}
    for i, line in enumerate(lines[1:], 1):
        if line.strip() == "---":
            return meta, lines[i + 1:]
        m = re.match(r"\s*([A-Za-z_][\w-]*)\s*:\s*(.*)$", line)
        if m:
            value = re.sub(r"(^|\s+)#.*$", "", m.group(2)).strip()
            if len(value) >= 2 and value[0] == value[-1] and value[0] in "'\"":
                value = value[1:-1]
            meta[m.group(1).lower()] = value
    return {}, lines


def first_heading(lines: list[str]) -> str:
    """The text of the first `# ` heading outside code fences, or ''."""
    fence = ""
    for line in lines:
        opened = FENCE.match(line)
        if fence:
            if opened and opened.group(1)[0] == fence[0] and len(opened.group(1)) >= len(fence):
                fence = ""
            continue
        if opened:
            fence = opened.group(1)
            continue
        m = re.match(r" {0,3}#\s+(.*?)(?:\s+#+)?\s*$", line)
        if m:
            return m.group(1)
    return ""


def read_decision(folder: str, name: str) -> Decision | None:
    """A decision file's id, title, topic and status; None when it has no id, in its
    front matter or at the start of its name."""
    try:
        with open(os.path.join(folder, name), encoding="utf-8") as f:
            lines = f.read().splitlines()
    except (OSError, UnicodeDecodeError):
        return None
    meta, body = front_matter(lines)
    named = DECISION_ID.match(name)
    found = DECISION_ID.fullmatch(meta.get("id", "")) or named
    if not found:
        return None
    stem = re.sub(r"\.md$", "", name[named.end():] if named else name, flags=re.I)
    status = meta.get("status") or "active"
    by = DECISION_ID.search(status) if REPLACED.match(status) else None
    return {
        "id": found.group(1),
        "file": name,
        "title": first_heading(body) or stem.strip("-_ ").replace("-", " ") or found.group(1),
        "topic": meta.get("topic", ""),
        "status": status,
        "replaced": bool(REPLACED.match(status)),
        "replaced_by": by.group(1) if by else "",
    }


def decision_line(d: Decision) -> str:
    line = f"- [ADR {d['id']}]({d['file']}) {d['title']}"
    if d["replaced"]:
        return line + (f", replaced by ADR {d['replaced_by']}" if d["replaced_by"] else f" ({d['status']})")
    return line + ("" if d["status"].lower() == "active" else f" ({d['status']})")


def render_index(decisions: list[Decision]) -> str:
    """INDEX.md: the active decisions by topic (those without one last, under Other),
    then the replaced ones; each by id, linked to its file, and title."""
    out = ["# Decisions", "",
           "Generated by `dec index` from the decision files in this folder: edit those, not this.", ""]
    if not decisions:
        return "\n".join([*out, "No decisions yet.", ""])
    active = sorted((d for d in decisions if not d["replaced"]), key=lambda d: d["id"])
    replaced = sorted((d for d in decisions if d["replaced"]), key=lambda d: d["id"])
    topics = sorted({d["topic"] for d in active if d["topic"]}, key=str.lower)
    groups = [(t, [d for d in active if d["topic"] == t]) for t in topics]
    loose = [d for d in active if not d["topic"]]
    if loose:
        groups.append(("Other" if topics or replaced else "", loose))
    if replaced:
        groups.append(("Replaced", replaced))
    for heading, rows in groups:
        if heading:
            out += [f"## {heading}", ""]
        out += [decision_line(d) for d in rows] + [""]
    return "\n".join(out)


def checkout_root(start: str) -> str:
    """The checkout START is in, a worktree's own folder included: where docs/decisions/ is."""
    return rev_parse(start, "--show-toplevel") or os.path.realpath(start)


def read_folder(folder: str) -> tuple[dict[str, Decision], list[str]]:
    """The folder's decisions by id, the first file for each, and a line for each repeated id."""
    names = sorted(n for n in os.listdir(folder) if n.lower().endswith(".md") and n != INDEX_NAME)
    first: dict[str, Decision] = {}
    repeats: list[str] = []
    for name in names:
        d = read_decision(folder, name)
        if d is None:
            continue
        if d["id"] in first:
            repeats.append(f"id {d['id']} is in both {first[d['id']]['file']} and {name}: give one a new id")
        else:
            first[d["id"]] = d
    return first, repeats


PLUGIN_DIR = os.path.dirname(os.path.dirname(os.path.realpath(__file__)))


def session_context(start: str) -> str:
    """What the SessionStart hook injects: rule.md, the ledger-keeping instruction,
    and adr-rule.md, citing ADRs in code comments, when the checkout START is in has
    ADRs; a project without them is not told about them."""
    def read(name: str) -> str:
        with open(os.path.join(PLUGIN_DIR, name), encoding="utf-8") as f:
            return f.read()
    parts = [read("rule.md")]
    folder = os.path.join(checkout_root(start), DECISIONS_DIR)
    try:
        has_adrs = os.path.isdir(folder) and bool(read_folder(folder)[0])
    except OSError:
        has_adrs = False
    if has_adrs:
        parts.append(read("adr-rule.md"))
    return "\n".join(parts)


def hook_session_start() -> None:
    """Prints the SessionStart hook's output for the payload on stdin; its cwd is the
    session's folder."""
    try:
        payload = json.loads(sys.stdin.read() or "{}")
    except ValueError:
        payload = {}
    start = payload.get("cwd") if isinstance(payload, dict) else None
    context = session_context(start if start and os.path.isdir(start) else os.getcwd())
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "SessionStart",
                                             "additionalContext": context}}))


def index_command(start: str, rest: list[str]) -> None:
    """dec index [--check]: write docs/decisions/INDEX.md, or check it is current."""
    if rest not in ([], ["--check"]):
        sys.exit("dec: index takes only --check")
    check = bool(rest)
    root = checkout_root(start)
    folder = os.path.join(root, DECISIONS_DIR)
    shown = f"{DECISIONS_DIR}/{INDEX_NAME}"
    if not os.path.isdir(folder):
        print(f"no {DECISIONS_DIR}/ folder in {os.path.basename(root)}: nothing to index")
        return
    first, repeats = read_folder(folder)
    text = render_index(list(first.values()))
    path = os.path.join(folder, INDEX_NAME)
    try:
        with open(path, encoding="utf-8") as f:
            current = f.read()
    except OSError:
        current = None
    if check:
        problems = repeats + ([] if current == text else [f"{shown} is out of date: run dec index"])
        if problems:
            sys.exit("\n".join(f"dec: {p}" for p in problems))
        print(f"{shown} is up to date")
        return
    if current == text:
        print(f"{shown} is up to date")
    else:
        write_file(path, text)
        print(f"wrote {shown}: {len(first)} decision{'' if len(first) == 1 else 's'}")
    if repeats:
        sys.exit("\n".join(f"dec: {p}" for p in repeats))


def write_file(path: str, text: str) -> None:
    with open(path + ".tmp", "w", encoding="utf-8") as f:
        f.write(text)
    os.replace(path + ".tmp", path)


PROMOTE_FLAGS = {"-t": "title", "--title": "title", "--topic": "topic", "--replaces": "replaces",
                 "--amends": "amends"}
PROMOTE_USAGE = ("dec promote N -t TITLE... [--topic TOPIC] [--replaces ID], or dec promote N --amends ID; "
                 "the text on stdin")


def promote_flags(tokens: list[str]) -> dict[str, str]:
    """-t TITLE... --topic TOPIC --replaces ID --amends ID, each value running to the next flag."""
    fields: dict[str, list[str]] = {"title": [], "topic": [], "replaces": [], "amends": []}
    current = None
    for tok in tokens:
        if tok in PROMOTE_FLAGS:
            current = PROMOTE_FLAGS[tok]
        elif current is None:
            sys.exit(f"dec: promote takes the text on stdin, not '{tok}': {PROMOTE_USAGE}")
        else:
            fields[current].append(tok)
    return {k: " ".join(v) for k, v in fields.items()}


def slug(title: str) -> str:
    """A file name's words from the title: lower case, hyphens, at most 60 characters."""
    words = re.findall(r"[a-z0-9]+", title.lower())
    out = ""
    for w in words:
        if out and len(out) + 1 + len(w) > 60:
            break
        out = f"{out}-{w}" if out else w[:60]
    return out or "decision"


def new_id(taken: set[str]) -> str:
    """The UTC time now with seconds, a second later for each id already taken."""
    t = time.time()
    while (found := time.strftime("%Y%m%d-%H%M%S", time.gmtime(t))) in taken:
        t += 1
    return found


def mark_replaced(path: str, by: str) -> None:
    """Set a decision file's status to `replaced by BY`, adding front matter when it has none."""
    with open(path, encoding="utf-8") as f:
        lines = f.read().splitlines(keepends=True)
    status = f"status: replaced by {by}\n"
    opened = bool(lines) and lines[0].strip() == "---"
    end = next((i for i, line in enumerate(lines[1:], 1) if line.strip() == "---"), None) if opened else None
    if end is None:
        lines = ["---\n", status, "---\n", *lines]
    else:
        at = next((i for i in range(1, end) if re.match(r"\s*status\s*:", lines[i], re.I)), None)
        if at is None:
            lines.insert(end, status)
        else:
            lines[at] = status
    write_file(path, "".join(lines))


def promote_text(d: Decision) -> str:
    """What `dec promote N` without a title shows: the row and what promote needs."""
    return "\n".join([show(d), "",
                      f"To promote it: dec promote {d['id']} -t TITLE... [--topic TOPIC] "
                      "[--replaces ID], with the decision and its reasons on stdin;",
                      f"or, to amend an ADR whose title it leaves true: dec promote {d['id']} --amends ID, "
                      "with what changes and why on stdin"])


def promote(root: str, session: str, data: Ledger, start: str, rest: list[str]) -> None:
    """dec promote N ...: write the decided row N as a decision file in docs/decisions/
    of the current checkout, mark the one it replaces, rewrite INDEX.md and note the
    file's id on the row."""
    n = number(rest[0]) if rest else None
    if n is None:
        sys.exit(f"dec: promote needs a decision number: {PROMOTE_USAGE}")
    d = decision(data, n)
    if d["status"] == "promoted":
        sys.exit(f"dec: #{n} is already promoted to ADR {d.get('adr', '')}")
    if d["status"] != "decided":
        sys.exit(f"dec: #{n} is open: decide it first (dec {n} ANSWER...)")
    flags = promote_flags(rest[1:])
    folder = os.path.join(checkout_root(start), DECISIONS_DIR)
    known = read_folder(folder)[0] if os.path.isdir(folder) else {}
    if flags["amends"]:
        amend(root, session, data, d, folder, known, flags)
        return
    if not flags["title"]:
        topics = sorted({k["topic"] for k in known.values() if k["topic"]}, key=str.lower)
        print(promote_text(d))
        if topics:
            print("topics in use: " + ", ".join(topics))
        return
    old = None
    if flags["replaces"]:
        if not DECISION_ID.fullmatch(flags["replaces"]):
            sys.exit(f"dec: --replaces takes an id such as 20261106-163402, not '{flags['replaces']}'")
        old = known.get(flags["replaces"])
        if old is None:
            sys.exit(f"dec: no decision file in {DECISIONS_DIR}/ has id {flags['replaces']}")
        if old["replaced"]:
            sys.exit(f"dec: ADR {old['id']} is already {old['status']}")
    body = "" if sys.stdin.isatty() else sys.stdin.read().strip()
    if not body:
        body = d["answer"]
    adr = new_id(set(known))
    name = f"{adr}-{slug(flags['title'])}.md"
    meta = [f"id: {adr}", "status: active", f"date: {adr[:4]}-{adr[4:6]}-{adr[6:8]}"]
    if flags["topic"]:
        meta.append(f"topic: {flags['topic']}")
    # ADR 20261216-144045 (amended): whole session and message ids, the gist a JSON string on its own line.
    found = d.get("origin")
    if found and found.get("message"):
        meta.append(f"origin: session {found['session']} message {found['message']}")
        if found.get("gist"):
            meta.append(f"gist: {json.dumps(found['gist'], ensure_ascii=False)}")
    else:
        meta.append(f"origin: session {session} #{n}")
    os.makedirs(folder, exist_ok=True)
    write_file(os.path.join(folder, name),
               "\n".join(["---", *meta, "---", f"# {' '.join(flags['title'].split())}", "", body, ""]))
    print(f"#{n} promoted to ADR {adr}: {DECISIONS_DIR}/{name}")
    if old is not None:
        mark_replaced(os.path.join(folder, old["file"]), adr)
        print(f"ADR {old['id']} ({old['file']}) is now replaced by ADR {adr}")
    d.update(status="promoted", adr=adr, promoted=now())
    save(root, session, data)
    first, _ = read_folder(folder)
    path = os.path.join(folder, INDEX_NAME)
    write_file(path, render_index(list(first.values())))
    print(f"wrote {DECISIONS_DIR}/{INDEX_NAME}")
    for line in point_agents_at_index(checkout_root(start)):
        print(line)


def amend(root: str, session: str, data: Ledger, d: Decision, folder: str, known: dict,
          flags: dict[str, str]) -> None:
    """dec promote N --amends ID: append the decided row D to ADR ID's file as an
    amendment, dated and with its origin, the text above it left as written, and
    note on the row that it amends that ADR."""
    # ADR 20261221-101910: a change that leaves an ADR's title true is appended to it.
    target = flags["amends"]
    if flags["title"] or flags["replaces"] or flags["topic"]:
        sys.exit("dec: --amends takes no title, topic or --replaces: the ADR keeps its own")
    if not DECISION_ID.fullmatch(target):
        sys.exit(f"dec: --amends takes an id such as 20261106-163402, not '{target}'")
    old = known.get(target)
    if old is None:
        sys.exit(f"dec: no decision file in {DECISIONS_DIR}/ has id {target}")
    if old["replaced"]:
        sys.exit(f"dec: ADR {old['id']} is {old['status']}: amend that one instead")
    body = "" if sys.stdin.isatty() else sys.stdin.read().strip()
    if not body:
        body = d["answer"]
    found = d.get("origin")
    if found and found.get("message"):
        origin = f"origin: session {found['session']} message {found['message']}"
    else:
        origin = f"origin: session {session} #{d['id']}"
    path = os.path.join(folder, old["file"])
    with open(path, encoding="utf-8") as f:
        text = f.read()
    amendment = f"## Amended {time.strftime('%Y-%m-%d')}\n\n{origin}\n\n{body}\n"
    write_file(path, f"{text.rstrip()}\n\n{amendment}")
    print(f"#{d['id']} amends ADR {old['id']}: {DECISIONS_DIR}/{old['file']}")
    d.update(status="promoted", adr=old["id"], amends=True, promoted=now())
    save(root, session, data)


INDEX_PATH = f"{DECISIONS_DIR}/{INDEX_NAME}"
IMPORTED = re.compile(r"(?:^|\s)@(?:\.{1,2}/)*" + re.escape(INDEX_PATH) + r"\b", re.M)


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
    write_file(path, head + block)


def point_agents_at_index(root: str) -> list[str]:
    """After a promotion, make agent sessions in the checkout ROOT see INDEX.md: the
    project's CLAUDE.md imports it (CLAUDE.md made when the project has none, the
    import added when neither CLAUDE.md nor .claude/CLAUDE.md has it), and an existing
    AGENTS.md, which cannot import, gets a line pointing at it. Returns what it did."""
    done = []
    claude = os.path.join(root, "CLAUDE.md")
    dotted = os.path.join(root, ".claude", "CLAUDE.md")
    texts = {p: read_text(p) for p in (claude, dotted)}
    if not any(t is not None and IMPORTED.search(t) for t in texts.values()):
        # The root file when there is one or neither is; .claude/CLAUDE.md when only it is.
        path = dotted if texts[claude] is None and texts[dotted] is not None else claude
        prefix = "../" if path == dotted else ""
        append_block(path, texts[path],
                     f"The project's ADRs, one file each in {DECISIONS_DIR}/ "
                     f"(read one for its reasons):\n\n@{prefix}{INDEX_PATH}\n")
        done.append(f"{os.path.relpath(path, root)} now imports {INDEX_PATH}")
    agents = os.path.join(root, "AGENTS.md")
    text = read_text(agents)
    if text is not None and INDEX_PATH not in text:
        append_block(agents, text,
                     f"The project's ADRs are listed in {INDEX_PATH}, one file each in "
                     f"{DECISIONS_DIR}/: read the index before changing what one decides.\n")
        done.append(f"AGENTS.md now points to {INDEX_PATH}")
    return done


def refuse_promoted(d: Decision) -> None:
    """Exit when row D is promoted: its ADR is replaced, never changed."""
    if d["status"] == "promoted":
        adr = d.get("adr", "")
        sys.exit(f"dec: #{d['id']} is promoted to ADR {adr}, which is not changed in place: add a new "
                 f"decision and promote it with dec promote N --amends {adr}, or --replaces {adr} "
                 "when the ADR's title no longer holds")


def main(argv: list[str]) -> None:
    args = sys.stdin.read().split() if argv == ["--stdin"] else list(argv)
    start, chosen = None, None
    while args[:1] in (["-d"], ["-s"]):
        if len(args) < 2:
            sys.exit(f"dec: {args[0]} needs a value")
        if args[0] == "-d":
            if not os.path.isdir(args[1]):
                sys.exit(f"dec: no such directory: {args[1]}")
            start = args[1]
        else:
            chosen = args[1]
        args = args[2:]
    cmd, rest = (args[0], args[1:]) if args else ("list", [])
    if cmd in ("-h", "--help", "help"):
        print(__doc__.strip())
        return
    if cmd == "statusline":
        statusline(rest, start, chosen)
        return
    if cmd == "index":
        index_command(start or os.getcwd(), rest)
        return
    if cmd == "hook":
        if rest != ["session-start"]:
            sys.exit("dec: hook takes session-start")
        hook_session_start()
        return
    root = project_root(start or os.getcwd())
    session = current_session(root, chosen)
    if cmd == "sessions":
        print(sessions_listing(root, session))
        return
    if session is None:
        if cmd == "count":
            print(0)
            return
        message = f"no ledger in {os.path.basename(root)} yet: /dec add inside Claude Code starts this session's ledger"
        if cmd in ("list", "-l", "sync"):
            print(message)
            return
        sys.exit(f"dec: {message}")
    data = load(root, session)
    n = number(cmd)
    if cmd == "n":
        d = next_open(data)
        if d is None:
            print("no open decisions")
            return
        n = d["id"]
    if n is not None:
        d = decision(data, n)
        if not rest:
            print(show(d))
            return
        refuse_promoted(d)
        settle(d, " ".join(rest), session)
        save(root, session, data)
        print(f"#{n} decided: {d['answer']}")
        if cmd == "n":
            following = next_open(data)
            print("\n" + (show(following) if following else "no open decisions left"))
        return
    if cmd in ("list", "-l", "sync"):
        colour = not os.environ.get("NO_COLOR") and sys.stdout.isatty()
        print(f"{os.path.basename(root)}, session {session[:8]}")
        print(table(data["decisions"], shutil.get_terminal_size((100, 24)).columns, colour))
        if cmd == "sync":
            rows = [d for d in data["decisions"] if d["status"] == "decided"]
            if rows:
                print("decided, not promoted: " + ", ".join(f"#{d['id']}" for d in rows)
                      + " (dec promote N)")
            print(SYNC_HINT)
        return
    if cmd == "promote":
        promote(root, session, data, start or os.getcwd(), rest)
        return
    if cmd == "add":
        text, rec, answer = split_flags(rest)
        if not text:
            sys.exit(ADD_HINT)
        d = add_decision(data, text, rec, answer)
        if answer:
            settle(d, answer, session)
        save(root, session, data)
        print(f"#{d['id']} added ({d['status']})")
        return
    if cmd == "count":
        print(counts(data["decisions"])[0])
        return
    if cmd == "path":
        print(ledger_path(root, session))
        return
    if cmd in ("rec", "edit", "reopen", "rm"):
        n = number(rest[0]) if rest else None
        if n is None:
            sys.exit(f"dec: {cmd} needs a decision number")
        d = decision(data, n)
        if cmd in ("edit", "reopen"):
            refuse_promoted(d)
        text = " ".join(rest[1:])
        if cmd == "rec":
            d["rec"], message = text, f"#{n} rec: {text}"
        elif cmd == "edit":
            if not text:
                sys.exit("dec: edit needs the new decision text")
            d["text"], message = text, f"#{n} decision: {text}"
        elif cmd == "reopen":
            d.update(status="open", decided="")
            message = f"#{n} open again"
        else:
            data["decisions"].remove(d)
            message = f"#{n} removed"
        save(root, session, data)
        print(message)
        return
    sys.exit(f"dec: unknown command '{cmd}' (dec -h for usage)")

