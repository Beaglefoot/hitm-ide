"""Tests for the `dec` decision ledger: adding, answering, listing order and clipping,
stable numbers, which project and session a run belongs to (git root, worktrees,
plain directories, CLAUDE_CODE_SESSION_ID, newest ledger, -s), the status-line
segment and wrapper, the /dec skill's shell block, and the plugin packaging.

`dec` runs as a subprocess in temp project directories, so real ledgers are never
touched.

Run with: uvx pytest tools/dec/scripts -v
"""
import json
import os
import re
import shlex
import shutil
import stat
import subprocess
import sys
import tomllib
from pathlib import Path

import pytest

SCRIPTS = Path(__file__).resolve().parent
PLUGIN = SCRIPTS.parent  # the tool's folder
TOOLS = PLUGIN.parent  # the hitm plugin's folder
REPO = TOOLS.parent
GIT = ["git", "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false"]
SESSION = "aaaa1111-2222-3333-4444-555555555555"
OTHER = "aabb2222-3333-4444-5555-666666666666"


@pytest.fixture
def project(tmp_path):
    p = tmp_path / "proj"
    (p / "src" / "deep").mkdir(parents=True)
    return p


@pytest.fixture
def dec(project):
    """Run dec in PROJECT (or cwd=) as Claude session SESSION (session=None for a plain
    pane), colour off unless asked."""
    def run(*args, cwd=None, stdin="", colour=False, session=SESSION):
        env = {**os.environ, "NO_COLOR": "1", "CLAUDE_CONFIG_DIR": str(project.parent / "claude-home")}
        for name in ("COLUMNS", "CLAUDE_CODE_SESSION_ID"):
            env.pop(name, None)
        if session:
            env["CLAUDE_CODE_SESSION_ID"] = session
        if colour:
            del env["NO_COLOR"]
        return subprocess.run([sys.executable, str(SCRIPTS / "dec"), *args], cwd=str(cwd or project),
                              input=stdin, text=True, capture_output=True, timeout=30, env=env)
    return run


def data_rows(listing):
    """The decision rows of a listing: after the session line and the column header."""
    return listing.stdout.splitlines()[2:-1]


def test_add_lists_the_decision_open_with_its_recommendation(dec):
    assert dec("add", "Where", "to", "store", "blocks", "-r", "home").stdout == "#1 added (open)\n"
    listing = dec()
    assert listing.returncode == 0
    head, header, row, summary = listing.stdout.splitlines()
    assert head == "proj, session aaaa1111"
    assert header.split() == ["#", "status", "decision", "rec", "answer"]
    assert row.startswith("  1  open      Where to store blocks") and row.endswith("home")
    assert summary == "1 open, 0 decided"
    assert dec("count").stdout == "1\n"


def test_answer_marks_decided_and_lists_open_before_decided(dec):
    dec("add", "Where to store blocks", "-r", "home")
    dec("add", "Enforce the fence", "-r", "yes")
    assert dec("1", "home,", "one", "file", "per", "project").stdout == "#1 decided: home, one file per project\n"
    listing = dec()
    first, second = data_rows(listing)
    assert first.startswith("  2  open      Enforce the fence")
    assert second.startswith("  1  decided   Where to store blocks") and second.endswith("home, one file per project")
    assert listing.stdout.endswith("1 open, 1 decided\n")


def test_listing_clips_long_cells_and_show_prints_them_whole(dec):
    answer = "we " + "really " * 20 + "keep it"
    dec("add", "Keep the cache", "-a", answer)
    (row,) = data_rows(dec())
    assert "…" in row and answer not in row
    shown = dec("1").stdout
    assert shown.startswith("#1 decided 20")
    assert shown.endswith(f"\ndecision: Keep the cache\nrec:\nanswer:   {answer}\n")


def test_numbers_are_never_reused_after_rm(dec):
    dec("add", "first")
    dec("add", "second")
    assert dec("rm", "1").stdout == "#1 removed\n"
    assert dec("add", "third").stdout == "#3 added (open)\n"
    assert [row.split()[0] for row in data_rows(dec())] == ["2", "3"]


def test_reopen_keeps_the_old_answer_for_reference(dec):
    dec("add", "Keep the cache", "-r", "yes")
    dec("1", "no,", "drop", "it")
    assert dec("reopen", "1").stdout == "#1 open again\n"
    assert dec("count").stdout == "1\n"
    assert "answer:   no, drop it" in dec("1").stdout


def test_n_walks_through_open_decisions_oldest_first(dec):
    for text in ("first", "second", "third"):
        dec("add", text)
    assert dec("n").stdout.startswith("#1 open (added ")
    settled = dec("n", "keep", "it").stdout
    assert settled.startswith("#1 decided: keep it\n\n#2 open (added ")
    dec("n", "drop", "it")
    assert dec("n", "rename", "it").stdout.endswith("\nno open decisions left\n")
    assert dec("n").stdout == "no open decisions\n"


def test_rec_and_edit_change_one_field_each(dec):
    dec("add", "Keep the cahce", "-r", "yes")
    dec("edit", "1", "Keep the cache")
    dec("rec", "1", "no")
    assert "decision: Keep the cache\nrec:      no\n" in dec("1").stdout


@pytest.mark.parametrize("args, message", [
    (("add",), "needs the decision text"),
    (("7", "whatever"), "no decision #7"),
    (("rm",), "needs a decision number"),
    (("frobnicate",), "unknown command"),
])
def test_usage_errors_name_the_problem(dec, args, message):
    result = dec(*args)
    assert result.returncode == 1 and message in result.stderr


def test_sync_lists_and_points_at_claude_code(dec):
    out = dec("sync").stdout
    assert out.splitlines()[1].startswith("no decisions yet") and "/dec sync" in out


@pytest.mark.parametrize("shell", ["bash", "zsh"])
def test_slash_dec_is_one_command_passing_quotes_as_text_and_errors_as_output(project, tmp_path, shell):
    """Claude Code pastes the /dec arguments into the skill's ```! block unescaped and
    evals it, so the block must keep them away from the shell. A worktree-isolated
    session refuses a compound command (`|| true`, `&&`, `;`), so the block is one
    command and errors exit 0 to reach the model."""
    if not shutil.which(shell):
        pytest.skip(f"no {shell}")
    home = tmp_path / "home"
    (home / ".local" / "bin").mkdir(parents=True)
    (home / ".local" / "bin" / "dec").symlink_to(SCRIPTS / "dec")
    block = re.search(r"```!\s*\n?([\s\S]*?)\n?```", (TOOLS / "skills" / "dec" / "SKILL.md").read_text()).group(1).strip()
    env = {**os.environ, "HOME": str(home), "CLAUDE_CODE_SESSION_ID": SESSION, "NO_COLOR": "1"}

    assert not re.search(r"\|\||&&|;", block)

    def slash(arguments):
        command = block.replace("$ARGUMENTS", arguments)
        result = subprocess.run([shell, "-c", f"eval {shlex.quote(command)}"], cwd=str(project), env=env,
                                text=True, capture_output=True, timeout=30)
        assert result.returncode == 0
        return result.stdout

    assert slash("add Keep `cb` in $HOME? -r it's cheap") == "#1 added (open)\n"
    assert slash("1 I disagree. Let's make it \"explicit\"") == "#1 decided: I disagree. Let's make it \"explicit\"\n"
    assert "decision: Keep `cb` in $HOME?\nrec:      it's cheap" in slash("1")
    assert slash("7 whatever") == "dec: no decision #7\n"


def test_subdirectories_and_worktrees_share_the_repository_ledger(dec, project, tmp_path):
    subprocess.run([*GIT, "-C", str(project), "init", "-q"], check=True, capture_output=True)
    subprocess.run([*GIT, "-C", str(project), "commit", "-q", "--allow-empty", "-m", "init"],
                   check=True, capture_output=True)
    worktree = tmp_path / "wt"
    subprocess.run([*GIT, "-C", str(project), "worktree", "add", "-b", "wt", str(worktree)],
                   check=True, capture_output=True)
    dec("add", "Keep the cache", cwd=project / "src" / "deep")
    assert dec("count", cwd=worktree).stdout == "1\n"
    assert dec("path", cwd=worktree).stdout == f"{project / '.claude' / 'decisions' / (SESSION + '.json')}\n"
    assert dec("-d", str(worktree), "count", cwd=tmp_path).stdout == "1\n"


def test_directories_outside_git_keep_separate_ledgers(dec, project, tmp_path):
    other = tmp_path / "other"
    other.mkdir()
    dec("add", "Keep the cache")
    assert dec("count", cwd=other).stdout == "0\n"
    assert dec("path").stdout != dec("path", cwd=other).stdout


def test_each_session_has_its_own_ledger_and_sessions_lists_them(dec):
    dec("add", "Keep the cache")
    assert dec("count", session=OTHER).stdout == "0\n"
    dec("add", "Drop the cache", "-a", "yes", session=OTHER)
    dec("add", "Rename it", session=OTHER)
    listing = dec("sessions").stdout.splitlines()
    assert listing[0] == "proj: 2 session ledgers"
    assert sorted(line[:10] for line in listing[1:]) == ["  aabb2222", "* aaaa1111"]
    assert any(line.startswith("  aabb2222") and line.endswith("1 open, 1 decided") for line in listing)


def test_a_pane_without_a_session_sees_the_newest_ledger_or_picks_one(dec, project):
    dec("add", "first")
    dec("add", "second", session=OTHER)
    old = project / ".claude" / "decisions" / (SESSION + ".json")
    os.utime(old, (old.stat().st_mtime - 3600, old.stat().st_mtime - 3600))
    assert dec(session=None).stdout.splitlines()[0] == "proj, session aabb2222"
    assert dec("-s", "aaaa", session=None).stdout.splitlines()[0] == "proj, session aaaa1111"
    assert "ambiguous" in dec("-s", "aa", session=None).stderr
    assert "unknown" in dec("-s", "zzz", session=None).stderr


def test_a_pane_with_no_ledgers_says_so(dec):
    assert dec(session=None).stdout.startswith("no ledger in proj yet")
    assert dec("count", session=None).stdout == "0\n"
    assert dec("add", "x", session=None).returncode == 1


def payload(project, session=None):
    info = {"workspace": {"project_dir": str(project)}, "model": {"display_name": "X"}}
    if session:
        info["session_id"] = session
    return json.dumps(info)


def test_statusline_counts_the_payload_session_before_the_environment(dec, project):
    dec("add", "Keep the cache")
    assert dec("statusline", cwd=project.parent, stdin=payload(project, SESSION)).stdout == "dec:1\n"
    assert dec("statusline", stdin=payload(project, OTHER)).stdout == "dec:0\n"
    assert dec("statusline", stdin=payload(project)).stdout == "dec:1\n"


def test_statusline_colours_open_decisions_and_dims_zero(dec, project):
    assert dec("statusline", stdin=payload(project, SESSION), colour=True).stdout == "\033[2mdec:0\033[0m\n"
    dec("add", "Keep the cache")
    assert dec("statusline", stdin=payload(project, SESSION), colour=True).stdout == "\033[33mdec:1\033[0m\n"


def test_statusline_appends_the_count_to_another_status_line(dec, project, tmp_path):
    inner, seen = tmp_path / "inner.sh", tmp_path / "seen.json"
    inner.write_text(f"#!/bin/sh\ncat > '{seen}'\nprintf 'model | proj\\nbar 12%%\\n'\n")
    inner.chmod(inner.stat().st_mode | stat.S_IEXEC)
    dec("add", "Keep the cache")
    assert dec("statusline", str(inner), stdin=payload(project, SESSION)).stdout == "model | proj  dec:1\nbar 12%\n"
    assert json.loads(seen.read_text())["workspace"]["project_dir"] == str(project)


def test_the_hitm_plugin_holds_dec_with_its_skill_and_hook():
    # ADR 20261221-091349: one plugin over tools/, holding every tool.
    market = json.loads((REPO / ".claude-plugin" / "marketplace.json").read_text())
    [entry] = market["plugins"]
    assert (REPO / entry["source"]).resolve() == TOOLS
    manifest = json.loads((TOOLS / ".claude-plugin" / "plugin.json").read_text())
    assert manifest["name"] == entry["name"] == "hitm" and len(manifest["version"].split(".")) == 3
    assert (TOOLS / "skills" / "dec" / "SKILL.md").exists()


def test_the_package_needs_only_the_standard_library():
    project = tomllib.loads((PLUGIN / "pyproject.toml").read_text())["project"]
    assert project["dependencies"] == []


def run_session_start(tmp_path, cwd):
    """The plugin's SessionStart hook as hooks.json registers it, for a session in CWD."""
    home = tmp_path / "home"
    home.mkdir(exist_ok=True)
    entries = json.loads((TOOLS / "hooks" / "hooks.json").read_text())["hooks"]["SessionStart"]
    [command] = [h["command"] for e in entries for h in e["hooks"] if "/dec/" in h["command"]]
    script = command.split('"')[1].replace("${CLAUDE_PLUGIN_ROOT}", str(TOOLS))
    env = {**os.environ, "HOME": str(home), "CLAUDE_PLUGIN_ROOT": str(TOOLS)}
    env.pop("DEC_BIN_DIR", None)
    payload = json.dumps({"session_id": SESSION, "cwd": str(cwd), "hook_event_name": "SessionStart"})
    result = subprocess.run(["bash", script], env=env, input=payload, text=True, capture_output=True, timeout=30)
    assert result.returncode == 0
    return home, json.loads(result.stdout)["hookSpecificOutput"]


def test_session_start_hook_links_dec_and_injects_the_rule(tmp_path):
    plain = tmp_path / "plain"
    plain.mkdir()
    home, injected = run_session_start(tmp_path, plain)
    assert (home / ".local" / "bin" / "dec").resolve() == (SCRIPTS / "dec").resolve()
    assert injected["hookEventName"] == "SessionStart"
    assert injected["additionalContext"] == (PLUGIN / "rule.md").read_text()


def test_session_start_hook_adds_the_adr_rule_only_where_the_checkout_has_adrs(tmp_path):
    rule, adr_rule = (PLUGIN / "rule.md").read_text(), (PLUGIN / "adr-rule.md").read_text()
    project = tmp_path / "project"
    folder = project / "docs" / "decisions"
    folder.mkdir(parents=True)
    subprocess.run(["git", "init", "-q", str(project)], check=True)
    (project / "src").mkdir()
    # An index alone is not an ADR.
    (folder / "INDEX.md").write_text("# Decisions\n")
    assert run_session_start(tmp_path, project / "src")[1]["additionalContext"] == rule
    (folder / "20261106-163402-fork.md").write_text("# Side discussions fork the main session\n")
    # From a subfolder too: the checkout's docs/decisions/ counts.
    assert run_session_start(tmp_path, project / "src")[1]["additionalContext"] == rule + "\n" + adr_rule
    assert "ADR 20261204-153000: the composer" in adr_rule


DECISION = """---
id: {id}
status: {status}          # or: replaced by 20261201-090000
date: 2026-11-06
topic: {topic}
origin: session cdf890cd #12
---
# {title}

What was decided.

## Why
Reasons.
"""


def write_decision(project, name, title, topic="", status="active", id_=None):
    folder = project / "docs" / "decisions"
    folder.mkdir(parents=True, exist_ok=True)
    found = re.match(r"\d{8}-\d{6}", name)
    (folder / name).write_text(DECISION.format(id=id_ or (found.group(0) if found else ""), status=status, topic=topic, title=title))


def test_index_lists_active_decisions_by_topic_then_the_replaced_ones(dec, project):
    write_decision(project, "20261106-163402-side-discussions-fork.md", "Side discussions fork the main session", "side-discussions")
    write_decision(project, "20261105-155012-build-on-vscode.md", "Build on VS Code", "architecture")
    write_decision(project, "20261107-100000-cards.md", "Cards in the panel", "", status="replaced by 20261201-090000")
    write_decision(project, "20261201-090000-cards-again.md", "Cards everywhere")
    (project / "docs" / "decisions" / "notes.md").write_text("# Not a decision\n")
    out = dec("index", session=None)
    assert out.returncode == 0, out.stderr
    assert out.stdout.strip() == "wrote docs/decisions/INDEX.md: 4 decisions"
    assert (project / "docs" / "decisions" / "INDEX.md").read_text() == "\n".join([
        "# Decisions",
        "",
        "Generated by `dec index` from the decision files in this folder: edit those, not this.",
        "",
        "## architecture",
        "",
        "- [ADR 20261105-155012](20261105-155012-build-on-vscode.md) Build on VS Code",
        "",
        "## side-discussions",
        "",
        "- [ADR 20261106-163402](20261106-163402-side-discussions-fork.md) Side discussions fork the main session",
        "",
        "## Other",
        "",
        "- [ADR 20261201-090000](20261201-090000-cards-again.md) Cards everywhere",
        "",
        "## Replaced",
        "",
        "- [ADR 20261107-100000](20261107-100000-cards.md) Cards in the panel, replaced by ADR 20261201-090000",
        "",
    ])
    again = dec("index", session=None)
    assert again.stdout.strip() == "docs/decisions/INDEX.md is up to date"
    assert dec("index", "--check", session=None).returncode == 0


def test_index_reads_hand_written_files_without_front_matter(dec, project):
    folder = project / "docs" / "decisions"
    folder.mkdir(parents=True)
    (folder / "20261106-163402-plain.md").write_text("```\n# not the title\n```\n# Plain one\n\nText.\n")
    (folder / "20261106-170000-no-heading.md").write_text("Just text.\n")
    assert dec("index", session=None).returncode == 0
    text = (folder / "INDEX.md").read_text()
    assert "- [ADR 20261106-163402](20261106-163402-plain.md) Plain one\n" in text
    assert "- [ADR 20261106-170000](20261106-170000-no-heading.md) no heading\n" in text
    assert "## " not in text


def test_index_check_fails_when_out_of_date_or_an_id_repeats(dec, project):
    write_decision(project, "20261106-163402-one.md", "One")
    check = dec("index", "--check", session=None)
    assert check.returncode == 1
    assert "docs/decisions/INDEX.md is out of date: run dec index" in check.stderr
    assert not (project / "docs" / "decisions" / "INDEX.md").exists()
    write_decision(project, "20261106-163402-two.md", "Two")
    out = dec("index", session=None)
    assert out.returncode == 1
    assert "id 20261106-163402 is in both 20261106-163402-one.md and 20261106-163402-two.md" in out.stderr
    assert "One" in (project / "docs" / "decisions" / "INDEX.md").read_text()
    assert "Two" not in (project / "docs" / "decisions" / "INDEX.md").read_text()


def test_index_without_a_decisions_folder_writes_nothing(dec, project):
    out = dec("index", session=None)
    assert out.returncode == 0
    assert "nothing to index" in out.stdout
    assert not (project / "docs").exists()


def test_index_belongs_to_the_worktree_not_the_main_checkout(dec, project, tmp_path):
    subprocess.run(["git", "init", "-q", str(project)], check=True)
    (project / "README").write_text("x")
    subprocess.run([*GIT, "-C", str(project), "add", "."], check=True)
    subprocess.run([*GIT, "-C", str(project), "commit", "-qm", "init"], check=True)
    tree = tmp_path / "tree"
    subprocess.run([*GIT, "-C", str(project), "worktree", "add", "-q", str(tree)], check=True)
    write_decision(tree, "20261106-163402-one.md", "One")
    assert dec("index", cwd=tree, session=None).returncode == 0
    assert (tree / "docs" / "decisions" / "INDEX.md").exists()
    assert not (project / "docs").exists()


def adr_files(project):
    folder = project / "docs" / "decisions"
    return sorted(p.name for p in folder.glob("*.md") if p.name != "INDEX.md") if folder.exists() else []


def test_promote_without_a_title_shows_the_row_and_the_topics_in_use(dec, project):
    write_decision(project, "20261105-155012-build-on-vscode.md", "Build on VS Code", "architecture")
    dec("add", "Where", "cards", "go", "-r", "panel", "-a", "in", "the", "panel")
    out = dec("promote", "1")
    assert out.returncode == 0, out.stderr
    assert "decision: Where cards go" in out.stdout and "answer:   in the panel" in out.stdout
    assert "dec promote 1 -t TITLE..." in out.stdout
    assert out.stdout.strip().endswith("topics in use: architecture")
    assert adr_files(project) == ["20261105-155012-build-on-vscode.md"]


def test_promote_writes_the_file_rewrites_the_index_and_marks_the_row(dec, project):
    dec("add", "Where cards go", "-r", "panel", "-a", "in the panel")
    body = "Cards show in the panel.\n\n## Why\nThe editor has no room.\n"
    out = dec("promote", "1", "-t", "Cards", "go", "in", "the", "panel", "--topic", "panel", stdin=body)
    assert out.returncode == 0, out.stderr
    [name] = adr_files(project)
    adr = name[:15]
    assert re.fullmatch(r"\d{8}-\d{6}-cards-go-in-the-panel\.md", name)
    assert f"#1 promoted to ADR {adr}: docs/decisions/{name}" in out.stdout
    assert (project / "docs" / "decisions" / name).read_text() == "\n".join([
        "---", f"id: {adr}", "status: active", f"date: {adr[:4]}-{adr[4:6]}-{adr[6:8]}", "topic: panel",
        f"origin: session {SESSION} #1", "---", "# Cards go in the panel", "",
        "Cards show in the panel.\n\n## Why\nThe editor has no room.", ""])
    assert f"- [ADR {adr}]({name}) Cards go in the panel" in (project / "docs" / "decisions" / "INDEX.md").read_text()
    assert dec("index", "--check").returncode == 0
    listing = dec().stdout
    assert data_rows(dec())[0].split()[1] == "promoted" and listing.endswith("0 open, 0 decided, 1 promoted\n")
    assert dec("1").stdout.startswith(f"#1 promoted to ADR {adr} (decided ")
    again = dec("promote", "1", "-t", "Again")
    assert again.returncode == 1 and f"already promoted to ADR {adr}" in again.stderr
    for args in (("1", "in", "the", "sidebar"), ("edit", "1", "Other"), ("reopen", "1")):
        refused = dec(*args)
        assert refused.returncode == 1 and f"--replaces {adr}" in refused.stderr
    assert "answer:   in the panel" in dec("1").stdout


def write_transcript(project, entries, session=SESSION):
    """A Claude Code transcript for SESSION under the test's CLAUDE_CONFIG_DIR, one entry a line."""
    folder = project.parent / "claude-home" / "projects" / "-tmp-proj"
    folder.mkdir(parents=True, exist_ok=True)
    lines = [json.dumps({"sessionId": session, **e}) for e in entries]
    (folder / f"{session}.jsonl").write_text("\n".join(lines) + "\n")


def said(uuid, content, **more):
    return {"type": "user", "uuid": uuid, "message": {"role": "user", "content": content}, **more}


def replied(uuid, text):
    return {"type": "assistant", "uuid": uuid, "message": {"role": "assistant", "content": [{"type": "text", "text": text}]}}


def test_answering_notes_the_message_it_was_settled_in_and_promote_writes_it(dec, project):
    write_transcript(project, [
        said("u1", "[M1] Where should the cards go?"),
        replied("a1", "Two places would work."),
        said("u2", "[M2] Put them in the panel, since the editor has no room for them"),
        {"type": "assistant", "uuid": "a2", "message": {"content": [{"type": "tool_use", "id": "t1", "name": "Bash", "input": {}}]}},
        said("u3", [{"type": "tool_result", "tool_use_id": "t1", "content": "ok"}]),
        said("u4", "<system-reminder>context</system-reminder>", isMeta=True),
    ])
    dec("add", "Where cards go", "-r", "panel")
    dec("1", "in the panel")
    row = json.loads((project / ".claude" / "decisions" / f"{SESSION}.json").read_text())["decisions"][0]
    assert row["origin"] == {"session": SESSION, "message": "u2",
                             "gist": "Put them in the panel, since the editor has no room for them"}
    assert f"origin:   session {SESSION[:8]}: Put them in the panel" in dec("1").stdout
    assert dec("promote", "1", "-t", "Cards").returncode == 0
    [name] = adr_files(project)
    text = (project / "docs" / "decisions" / name).read_text()
    assert f"origin: session {SESSION} message u2\n" in text
    assert 'gist: "Put them in the panel, since the editor has no room for them"\n' in text


def test_a_short_answer_quotes_claudes_last_sentence_before_it(dec, project):
    write_transcript(project, [
        said("u1", "[M1] Look at P41"),
        replied("a1", "Here is what I found.\n\n```text\nnot this.\n```\n\nShould the **cache** stay warm? (#1)"),
        said("u2", "<command-name>/dec</command-name>\n<command-args>1 agree</command-args>"),
        said("u3", "<local-command-stdout>#1 decided</local-command-stdout>"),
    ])
    dec("add", "Cache", "-a", "warm")
    row = json.loads((project / ".claude" / "decisions" / f"{SESSION}.json").read_text())["decisions"][0]
    assert row["origin"] == {"session": SESSION, "message": "u2", "gist": "Should the cache stay warm? (#1) → /dec 1 agree"}


def test_without_a_transcript_a_decision_has_no_origin(dec, project):
    dec("add", "Cache", "-a", "warm")
    row = json.loads((project / ".claude" / "decisions" / f"{SESSION}.json").read_text())["decisions"][0]
    assert "origin" not in row


def test_promote_without_text_keeps_the_answer_and_refuses_an_open_row(dec, project):
    dec("add", "Where cards go", "-a", "in the panel")
    dec("add", "Colour", "-r", "teal")
    out = dec("promote", "2", "-t", "Colour")
    assert out.returncode == 1 and "#2 is open: decide it first" in out.stderr
    assert dec("promote", "1", "-t", "Карточки").returncode == 0
    [name] = adr_files(project)
    assert name.endswith("-decision.md")
    assert (project / "docs" / "decisions" / name).read_text().endswith("# Карточки\n\nin the panel\n")


def test_promote_replaces_marks_the_old_file_with_or_without_front_matter(dec, project):
    write_decision(project, "20261106-163402-old.md", "Old way", "panel")
    (project / "docs" / "decisions" / "20261107-100000-plain.md").write_text("# Plain\n\nText.\n")
    dec("add", "One", "-a", "new way")
    dec("add", "Two", "-a", "newer way")
    dec("add", "Three", "-a", "x")
    first = dec("promote", "1", "-t", "New way", "--replaces", "20261106-163402")
    assert first.returncode == 0, first.stderr
    new = next(n for n in adr_files(project) if n.endswith("-new-way.md"))[:15]
    old = (project / "docs" / "decisions" / "20261106-163402-old.md").read_text()
    assert f"status: replaced by {new}\n" in old and "status: active" not in old
    assert "# Old way" in old
    index = (project / "docs" / "decisions" / "INDEX.md").read_text()
    assert f"- [ADR 20261106-163402](20261106-163402-old.md) Old way, replaced by ADR {new}" in index
    assert dec("promote", "2", "-t", "Plainer", "--replaces", "20261107-100000").returncode == 0
    plain = (project / "docs" / "decisions" / "20261107-100000-plain.md").read_text()
    assert re.fullmatch(r"---\nstatus: replaced by \d{8}-\d{6}\n---\n# Plain\n\nText.\n", plain)
    again = dec("promote", "3", "-t", "X", "--replaces", "20261106-163402")
    assert again.returncode == 1 and f"ADR 20261106-163402 is already replaced by {new}" in again.stderr
    assert "no decision file" in dec("promote", "3", "-t", "X", "--replaces", "20261231-000000").stderr
    assert "takes an id" in dec("promote", "3", "-t", "X", "--replaces", "old").stderr
    assert "not 'X'" in dec("promote", "3", "X").stderr


def test_promote_amends_appends_to_the_adr_and_leaves_its_title_and_the_index(dec, project):
    write_decision(project, "20261106-163402-old.md", "Old way", "panel")
    dec("add", "Old way, in the sidebar too", "-a", "the sidebar as well")
    dec("add", "Two", "-a", "x")
    dec("promote", "2", "-t", "Other")
    path = project / "docs" / "decisions" / "20261106-163402-old.md"
    before = path.read_text()
    index = (project / "docs" / "decisions" / "INDEX.md").read_text()
    out = dec("promote", "1", "--amends", "20261106-163402", stdin="It shows in the sidebar too.\n\n## Why\nUsers look there.\n")
    assert out.returncode == 0, out.stderr
    assert out.stdout == "#1 amends ADR 20261106-163402: docs/decisions/20261106-163402-old.md\n"
    after = path.read_text()
    assert after.startswith(before.rstrip())
    assert re.search(rf"\n\n## Amended \d{{4}}-\d{{2}}-\d{{2}}\n\norigin: session {SESSION} #1\n\n"
                     r"It shows in the sidebar too.\n\n## Why\nUsers look there.\n$", after)
    assert len(adr_files(project)) == 2  # the old one and #2's: no new file
    assert (project / "docs" / "decisions" / "INDEX.md").read_text() == index
    assert dec("1").stdout.startswith("#1 amends ADR 20261106-163402 (decided ")
    assert "--amends 20261106-163402" in dec("reopen", "1").stderr


def test_promote_amends_refuses_a_title_a_replaced_adr_and_an_unknown_id(dec, project):
    write_decision(project, "20261106-163402-old.md", "Old way", "panel")
    dec("add", "One", "-a", "new way")
    dec("add", "Two", "-a", "more")
    dec("promote", "1", "-t", "New way", "--replaces", "20261106-163402")
    refused = dec("promote", "2", "--amends", "20261106-163402")
    assert refused.returncode == 1 and "is replaced by" in refused.stderr and "amend that one instead" in refused.stderr
    assert "takes no title" in dec("promote", "2", "-t", "X", "--amends", "20261106-163402").stderr
    assert "no decision file" in dec("promote", "2", "--amends", "20261231-000000").stderr
    assert "takes an id" in dec("promote", "2", "--amends", "old").stderr


def test_sync_names_the_decided_rows_not_promoted(dec, project):
    dec("add", "One", "-a", "a")
    dec("add", "Two", "-r", "b")
    dec("add", "Three", "-a", "c")
    dec("promote", "1", "-t", "One")
    out = dec("sync").stdout
    assert "decided, not promoted: #3 (dec promote N)" in out


def test_a_row_promoted_before_promoted_was_a_status_reads_as_promoted(dec, project):
    dec("add", "One", "-a", "a")
    path = Path(dec("path").stdout.strip())
    data = json.loads(path.read_text())
    data["decisions"][0]["adr"] = "20261106-163402"
    path.write_text(json.dumps(data))
    assert dec("1").stdout.startswith("#1 promoted to ADR 20261106-163402")
    assert "is promoted to ADR 20261106-163402" in dec("reopen", "1").stderr


IMPORT_BLOCK = ("The project's ADRs, one file each in docs/decisions/ (read one for its reasons):\n\n"
                "@docs/decisions/INDEX.md\n")


def test_promote_imports_the_index_in_claude_md_once(dec, project):
    (project / "CLAUDE.md").write_text("# Proj\n\nRules.")
    dec("add", "One", "-a", "a")
    dec("add", "Two", "-a", "b")
    out = dec("promote", "1", "-t", "One")
    assert out.returncode == 0, out.stderr
    assert "CLAUDE.md now imports docs/decisions/INDEX.md" in out.stdout
    assert (project / "CLAUDE.md").read_text() == "# Proj\n\nRules.\n\n" + IMPORT_BLOCK
    second = dec("promote", "2", "-t", "Two")
    assert "now imports" not in second.stdout
    assert (project / "CLAUDE.md").read_text().count("@docs/decisions/INDEX.md") == 1


def test_promote_makes_claude_md_and_index_leaves_it_alone(dec, project):
    write_decision(project, "20261105-155012-build-on-vscode.md", "Build on VS Code")
    assert dec("index").returncode == 0
    assert not (project / "CLAUDE.md").exists()
    dec("add", "One", "-a", "a")
    assert dec("promote", "1", "-t", "One").returncode == 0
    assert (project / "CLAUDE.md").read_text() == IMPORT_BLOCK


@pytest.mark.parametrize("where, text", [
    ("CLAUDE.md", "See @./docs/decisions/INDEX.md for ADRs.\n"),
    (".claude/CLAUDE.md", "@../docs/decisions/INDEX.md\n"),
])
def test_promote_keeps_an_import_already_there(dec, project, where, text):
    (project / where).parent.mkdir(exist_ok=True)
    (project / where).write_text(text)
    dec("add", "One", "-a", "a")
    out = dec("promote", "1", "-t", "One")
    assert "now imports" not in out.stdout
    assert (project / where).read_text() == text
    assert where == "CLAUDE.md" or not (project / "CLAUDE.md").exists()


def test_promote_imports_from_dot_claude_when_only_it_has_claude_md(dec, project):
    (project / ".claude").mkdir()
    (project / ".claude" / "CLAUDE.md").write_text("Rules.\n")
    dec("add", "One", "-a", "a")
    out = dec("promote", "1", "-t", "One")
    assert ".claude/CLAUDE.md now imports docs/decisions/INDEX.md" in out.stdout
    assert (project / ".claude" / "CLAUDE.md").read_text().endswith("\n\n@../docs/decisions/INDEX.md\n")
    assert not (project / "CLAUDE.md").exists()


def test_promote_points_an_existing_agents_md_at_the_index_once(dec, project):
    dec("add", "One", "-a", "a")
    dec("promote", "1", "-t", "One")
    assert not (project / "AGENTS.md").exists()
    (project / "AGENTS.md").write_text("# Agents\n")
    dec("add", "Two", "-a", "b")
    dec("add", "Three", "-a", "c")
    out = dec("promote", "2", "-t", "Two")
    assert "AGENTS.md now points to docs/decisions/INDEX.md" in out.stdout
    pointer = ("# Agents\n\nThe project's ADRs are listed in docs/decisions/INDEX.md, one file each in "
               "docs/decisions/: read the index before changing what one decides.\n")
    assert (project / "AGENTS.md").read_text() == pointer
    assert "AGENTS.md" not in dec("promote", "3", "-t", "Three").stdout
    assert (project / "AGENTS.md").read_text() == pointer


# uv and pip put a shell trampoline above a script whose interpreter path they will
# not write as a shebang: a string statement before the script's own lines, after
# which a `from __future__` import is refused. The launcher must run under it.
TRAMPOLINE = "#!/bin/sh\n'''exec' python3 \"$0\" \"$@\"\n' '''\n"


def test_the_launcher_runs_under_an_installer_s_shell_trampoline(tmp_path):
    body = (SCRIPTS / "dec").read_text().split("\n", 1)[1]
    script = tmp_path / "dec"
    script.write_text(TRAMPOLINE + body)
    env = {**os.environ, "PYTHONPATH": str(SCRIPTS)}
    out = subprocess.run([sys.executable, str(script), "-h"], capture_output=True, text=True, env=env)
    assert out.returncode == 0, out.stderr
    assert out.stdout.startswith("dec:")
