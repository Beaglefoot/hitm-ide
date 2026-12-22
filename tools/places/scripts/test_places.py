"""Tests for `places`: the index it keeps of the project's files and transcripts, the
providers it finds and what each one's part holds, what a run reads again, `places
where`, and the packaging. The terms provider's own rules are tested with `terms`.

`places` runs as a subprocess in temp project directories, with two providers of the
tests' own (fruit and veg) found through PYTHONPATH; each logs what it was given.

Run with: uvx pytest tools/places/scripts -v
"""
import json
import os
import re
import subprocess
import sys
import tomllib
from pathlib import Path

import pytest

SCRIPTS = Path(__file__).resolve().parent
TOOL = SCRIPTS.parent
GIT = ["git", "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false"]
SESSION = "aaaa1111-2222-3333-4444-555555555555"

# A provider that finds one word on each line it is given, and logs every call.
PROVIDER = '''
import os

NAME = "{name}"
VERSION = 1


class Reader:
    def __init__(self, root, state):
        self.key = os.environ.get("{env}_KEY", "k")
        self.state = {{"runs": state.get("runs", 0) + 1}}
        self.marks = dict(m.split("=") for m in os.environ.get("{env}_MARKS", "").split() if m)

    def file_key(self, path):
        return self.marks.get(path, "")

    def places(self, text, kind, path):
        with open(os.environ["PROVIDER_LOG"], "a") as f:
            f.write(f"{name} {{kind}} {{path}}\\n")
        return [[n, line.index("{word}"), "{word}", "{word}"]
                for n, line in enumerate(text.splitlines(), 1) if "{word}" in line]


def reader(root, state):
    return Reader(root, state)
'''


@pytest.fixture
def project(tmp_path):
    p = tmp_path / "proj"
    p.mkdir()
    subprocess.run([*GIT, "-C", str(p), "init", "-q"], check=True, capture_output=True)
    return p


@pytest.fixture
def providers(tmp_path):
    folder = tmp_path / "providers"
    folder.mkdir()
    for name, env, word in (("fruit", "FRUIT", "apple"), ("veg", "VEG", "carrot")):
        (folder / f"places_provider_{name}.py").write_text(PROVIDER.format(name=name, env=env, word=word))
    return folder


@pytest.fixture
def places(project, providers, tmp_path):
    """Run places in PROJECT with the tests' providers; returns the result and what the
    providers were given in that run."""
    log = tmp_path / "provided.log"

    def run(*args, env=None):
        log.write_text("")
        full = {**os.environ, "PYTHONPATH": str(providers), "PROVIDER_LOG": str(log),
                "CLAUDE_CONFIG_DIR": str(tmp_path / "claude-home"), **(env or {})}
        result = subprocess.run([sys.executable, str(SCRIPTS / "places"), *args], cwd=str(project),
                                text=True, capture_output=True, timeout=60, env=full)
        result.provided = sorted(log.read_text().splitlines())
        return result
    return run


def index(project):
    return json.loads((project / ".claude" / "hitm" / "index.json").read_text())


def transcript(tmp_path, project, *lines):
    """A transcript Claude Code keeps for PROJECT, of user messages (id, text)."""
    folder = tmp_path / "claude-home" / "projects" / re.sub(r"[^a-zA-Z0-9]", "-", os.path.realpath(project))
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{SESSION}.jsonl"
    with path.open("a") as f:
        for uuid, text in lines:
            f.write(json.dumps({"type": "user", "uuid": uuid, "timestamp": "2026-12-21T10:00:00Z",
                                "message": {"role": "user", "content": text}}) + "\n")
    return path


def test_each_provider_keeps_its_own_part_of_each_file(places, project):
    (project / "a.md").write_text("An apple.\nA carrot and an apple.\n")
    (project / "b.py").write_text("x = 1  # a carrot\n")
    result = places("index")
    assert result.returncode == 0, result.stderr
    files = index(project)["files"]
    assert files["a.md"]["places"]["fruit"]["hits"] == [[1, 3, "apple", "apple"], [2, 16, "apple", "apple"]]
    assert files["a.md"]["places"]["veg"]["hits"] == [[2, 2, "carrot", "carrot"]]
    # A code file is given as its comments, at their places in the file.
    assert files["b.py"]["places"]["veg"]["hits"] == [[1, 11, "carrot", "carrot"]]
    assert result.provided == ["fruit comment b.py", "fruit markdown a.md", "veg comment b.py", "veg markdown a.md"]
    assert "fruit: 2 places in files, 0 in conversations" in result.stdout.splitlines()
    assert index(project)["providers"]["fruit"]["state"] == {"runs": 1}


def test_a_run_reads_only_what_changed_and_for_the_provider_it_changed_for(places, project):
    (project / "a.md").write_text("An apple.\n")
    (project / "b.md").write_text("A carrot.\n")
    places("index")
    assert places("index").provided == []
    (project / "a.md").write_text("An apple, and another apple.\n")
    assert places("index").provided == ["fruit markdown a.md", "veg markdown a.md"]
    # A provider whose rules or inputs changed reads every file again; the other none.
    assert places("index", env={"FRUIT_KEY": "new"}).provided == ["fruit markdown a.md", "fruit markdown b.md"]
    # A file's own key reads that file again, for that provider only.
    assert places("index", env={"FRUIT_KEY": "new", "VEG_MARKS": "b.md=1"}).provided == ["veg markdown b.md"]
    assert index(project)["files"]["b.md"]["places"]["veg"]["key"] == "1"


def test_a_provider_that_changed_reads_a_transcript_again_and_the_others_only_what_it_added(
        places, project, tmp_path):
    transcript(tmp_path, project, ("u1", "an apple and a carrot"))
    places("index")
    sessions = index(project)["sessions"]
    assert sessions[SESSION]["places"]["fruit"][0][:6] == ["u1", 1, "user", 0, 1, 3]
    transcript(tmp_path, project, ("u2", "a carrot"))
    assert places("index").provided == ["fruit message None", "veg message None"]
    result = places("index", env={"VEG_KEY": "new"})
    assert result.provided == ["veg message None", "veg message None"]
    held = index(project)["sessions"][SESSION]["places"]
    assert [p[0] for p in held["fruit"]] == ["u1"]
    assert [p[0] for p in held["veg"]] == ["u1", "u2"]


def test_where_lists_a_key_in_files_then_in_conversations(places, project, tmp_path):
    (project / "a.md").write_text("Nothing.\nAn apple.\n")
    transcript(tmp_path, project, ("u1", "one apple please"))
    result = places("where", "apple")
    assert result.stdout.splitlines() == ["a.md:2: apple (fruit)", "aaaa1111 M1 (you): apple (fruit): one apple please"]
    assert places("where", "pear").stdout == "nothing recorded for 'pear'\n"


def test_view_writes_a_transcript_as_the_text_its_places_land_on(places, project, tmp_path):
    transcript(tmp_path, project, ("u1", "[M1] first"), ("u2", "two lines\nwith an apple"), ("u3", "<command-name>/dec</command-name><command-args>3</command-args>"))
    places("index")
    view = json.loads(places("view", SESSION, "missing").stdout)
    assert list(view) == [SESSION]
    text, starts = view[SESSION]["text"].split("\n"), dict(view[SESSION]["messages"])
    assert text[:7] == ["# Session aaaa1111", "", "## M1 (you)", "", "first", "", "## M2 (you)"]
    # A place's line and column, from the index, land on its text in the view.
    uuid, _, _, _, line, col, matched = index(project)["sessions"][SESSION]["places"]["fruit"][0][:7]
    assert text[starts[uuid] + line - 1][col:col + len(matched)] == "apple"
    # A command is not numbered: it follows M2.
    assert text[starts["u3"] - 2] == "## M2 (you)"


def write_session(tmp_path, project, sid, items, mtime):
    """A transcript of raw entries for session SID, last changed at MTIME."""
    folder = tmp_path / "claude-home" / "projects" / re.sub(r"[^a-zA-Z0-9]", "-", os.path.realpath(project))
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{sid}.jsonl"
    path.write_text("".join(json.dumps(i) + "\n" for i in items))
    os.utime(path, (mtime, mtime))


def said(uuid, text, who="user", **more):
    content = [{"type": "text", "text": text}] if who == "assistant" else text
    return {"type": who, "uuid": uuid, "message": {"role": who, "content": content}, **more}


def test_search_finds_messages_by_their_text_newest_session_first(places, project, tmp_path):
    write_session(tmp_path, project, "old11111-0000", [said("o1", "An Apple a day")], 1000)
    write_session(tmp_path, project, "new22222-0000", [
        said("n1", "[M1] first"),
        said("n2", "Here is\nthe APPLE you asked for", "assistant"),
        said("n3", "a tool result", "user", isMeta=True),
        said("n4", "[M2] no fruit here"),
        said("n5", "[M3] apple again, apple twice"),
    ], 2000)
    result = places("search", "apple")
    assert result.returncode == 0, result.stderr
    # Any case, one line per message, Claude's replies too, numbered as the panel numbers them.
    assert result.stdout.splitlines() == [
        "new22222 M1 (Claude): the APPLE you asked for",
        "new22222 M3 (you): apple again, apple twice",
        "old11111 M1 (you): An Apple a day",
    ]
    hits = [json.loads(line) for line in places("search", "--json", "apple").stdout.splitlines()]
    assert hits[0] == {"session": "new22222-0000", "message": "n2", "label": "M1 (Claude)", "who": "assistant",
                       "line": 2, "column": 4, "text": "the APPLE you asked for", "modified": 2000000}
    assert [h["message"] for h in hits] == ["n2", "n5", "o1"]
    # Nothing is kept for it.
    assert not (project / ".claude" / "hitm" / "index.json").exists()


def test_search_numbers_a_side_discussion_and_skips_a_fork_s_copy(places, project, tmp_path):
    write_session(tmp_path, project, "side3333-0000", [
        said("c1", "[M1] a pear from the parent", forkedFrom={"sessionId": "x"}),
        said("s1", "[Side discussion S2] The user selected this passage to discuss:\n\n> text\n\nwhy a pear?"),
        said("s2", "[S2.M2] another pear"),
    ], 1000)
    assert places("search", "pear").stdout.splitlines() == [
        "side3333 S2.M1 (you): why a pear?",
        "side3333 S2.M2 (you): another pear",
    ]
    assert places("search", "plum").stdout == "no message in this project's conversations holds 'plum'\n"
    assert places("search", "--json", "plum").stdout == ""
    assert places("search").returncode == 1


def test_the_index_is_local_and_the_one_terms_kept_before_is_removed(places, project):
    old = project / ".claude" / "terms.index.json"
    old.parent.mkdir()
    old.write_text("{}")
    exclude = project / ".git" / "info" / "exclude"
    exclude.write_text("/.claude/terms.index.json\n")
    places("index")
    places("index")
    assert not old.exists()
    assert exclude.read_text().splitlines() == ["/.claude/hitm/index.json"]


def test_an_index_of_another_layout_starts_over(places, project):
    (project / "a.md").write_text("An apple.\n")
    (project / ".claude" / "hitm").mkdir(parents=True)
    (project / ".claude" / "hitm" / "index.json").write_text(json.dumps({"version": 0, "files": {"a.md": {}}}))
    assert places("index").provided == ["fruit markdown a.md", "veg markdown a.md"]


def test_language_saves_the_answer_in_gitattributes(places, project):
    assert places("language", "*.fs", "F#").stdout == ".gitattributes: *.fs linguist-language=F#\n"
    result = places("language", "*.fs", "Nothing")
    assert result.returncode == 1 and result.stderr == "places: no lexer of code is named 'Nothing'\n"


def test_comments_are_read_by_the_bundled_pygments(places, project):
    (project / "a.js").write_text("let x = 1; // a carrot\n")
    out = json.loads(places("comments", "a.js").stdout)
    assert out == {"path": "a.js", "language": "JavaScript", "text": "              a carrot\n"}


def test_the_package_pins_the_bundled_pygments():
    # The extension and the plugin read comments with the wheel in vendor/, CI with the
    # Pygments pip installs: both must be one version, reading alike.
    project = tomllib.loads((TOOL / "pyproject.toml").read_text())["project"]
    wheels = [p.name for p in (SCRIPTS / "vendor").glob("pygments-*.whl")]
    assert wheels == [f"pygments-{project['dependencies'][0].split('==')[1]}-py3-none-any.whl"]
    assert project["dependencies"][0].startswith("pygments==")


# uv and pip put a shell trampoline above a script whose interpreter path they will
# not write as a shebang: a string statement before the script's own lines, after
# which a `from __future__` import is refused. The launcher must run under it.
TRAMPOLINE = "#!/bin/sh\n'''exec' python3 \"$0\" \"$@\"\n' '''\n"


def test_the_launcher_runs_under_an_installer_s_shell_trampoline(tmp_path):
    body = (SCRIPTS / "places").read_text().split("\n", 1)[1]
    script = tmp_path / "places"
    script.write_text(TRAMPOLINE + body)
    env = {**os.environ, "PYTHONPATH": str(SCRIPTS)}
    out = subprocess.run([sys.executable, str(script), "-h"], capture_output=True, text=True, env=env)
    assert out.returncode == 0, out.stderr
    assert out.stdout.startswith("places:")
