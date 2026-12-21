"""Tests for the references provider of `places` (P103): the cases the TypeScript tests
run too (references_cases.json), and one index run over a project with a remote.

Run with: uvx pytest tools/places/scripts -v
"""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import places_provider_references as refs
import pytest

SCRIPTS = Path(__file__).resolve().parent
CASES = json.loads((SCRIPTS / "references_cases.json").read_text(encoding="utf-8"))
GIT = ["git", "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false"]


@pytest.mark.parametrize("case", CASES["cases"], ids=lambda c: c["name"])
def test_the_provider_records_what_the_cases_say(case):
    remote = {**CASES["context"], **case.get("context", {})}["remote"]
    origin = refs.parse_remote(remote) if remote else None
    assert refs.find(case["text"], case["kind"], case["path"], origin) == case["places"]


@pytest.mark.parametrize("url, origin", [
    ("git@github.com:o/r.git", ("github.com", "o/r", True)),
    ("https://github.com/o/r", ("github.com", "o/r", True)),
    ("ssh://git@GitLab.Example.com:2222/g/sub/p.git", ("gitlab.example.com", "g/sub/p", False)),
])
def test_the_origin_is_read_from_the_remote_as_the_editor_reads_it(url, origin):
    assert refs.parse_remote(url) == origin


@pytest.mark.parametrize("url, key", [
    ("https://github.com/o/r/pull/12", "github.com/o/r#12"),
    ("https://gitlab.example.com/g/sub/p/-/work_items/3", "gitlab.example.com/g/sub/p#3"),
    ("https://gitlab.example.com/groups/g/sub/-/epics/6", "gitlab.example.com/g/sub&6"),
    ("https://github.com/o/r/discussions/4", None),
])
def test_a_link_is_an_issue_by_its_shape(url, key):
    assert refs.issue_from_url(url) == key


def test_an_index_run_records_where_items_are_cited_and_a_new_remote_reads_again(tmp_path):
    project = tmp_path / "proj"
    project.mkdir()
    subprocess.run([*GIT, "-C", str(project), "init", "-q"], check=True)
    subprocess.run([*GIT, "-C", str(project), "remote", "add", "origin", "git@github.com:o/r.git"], check=True)
    (project / "docs").mkdir()
    (project / "docs" / "notes.md").write_text("Builds on ADR 20261221-084942, see #4 and o/r#5.\n")
    (project / "a.py").write_text("x = 1  # ADR 20261221-084942: P13\n")
    home = tmp_path / "claude-home"
    folder = home / "projects" / re.sub(r"[^a-zA-Z0-9]", "-", os.path.realpath(project))
    folder.mkdir(parents=True)
    (folder / "aaaa1111-2222-3333-4444-555555555555.jsonl").write_text(json.dumps(
        {"type": "user", "uuid": "u1", "timestamp": "2026-12-21T10:00:00Z",
         "message": {"role": "user", "content": "is #4 done?"}}) + "\n")

    def places(*args):
        env = {**os.environ, "CLAUDE_CONFIG_DIR": str(home)}
        out = subprocess.run([sys.executable, str(SCRIPTS / "places"), *args], cwd=project,
                             capture_output=True, text=True, timeout=60, env=env)
        assert out.returncode == 0, out.stderr
        return out.stdout.splitlines()

    assert "references: 4 places in files, 1 in conversations" in places("index")
    assert places("where", "adr:20261221-084942") == [
        "a.py:1: ADR 20261221-084942 (references)", "docs/notes.md:1: ADR 20261221-084942 (references)"]
    # A bare #4 counts in a message, not in a file.
    assert places("where", "github.com/o/r#4") == ["aaaa1111 M1 (you): #4 (references): is #4 done?"]
    index = json.loads((project / ".claude" / "hitm" / "index.json").read_text())
    assert index["providers"]["references"]["key"] == "github.com/o/r"

    subprocess.run([*GIT, "-C", str(project), "remote", "set-url", "origin", "git@github.com:o/other.git"], check=True)
    # The origin is the provider's key: a new one reads every file and transcript again.
    assert places("where", "github.com/o/other#4") == ["aaaa1111 M1 (you): #4 (references): is #4 done?"]
    assert places("where", "github.com/o/r#5") == ["docs/notes.md:1: o/r#5 (references)"]
