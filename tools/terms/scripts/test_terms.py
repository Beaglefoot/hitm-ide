"""Tests for `terms`: proposing and settling entries, where words were seen, the
retired-word check (prose only, settled terms masked, inflection wildcards), dismissed
entries, which project a run belongs to and the git exclude, the status-line segment,
the SessionStart and Stop hooks, the /terms skill's shell block, and the packaging.

`terms` runs as a subprocess in temp project directories, so real lists are never
touched.

Run with: uvx pytest tools/terms/scripts -v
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
FEATURE_VIEW = ["propose", "a", "named", "set", "of", "features", "-w", "feature", "set", "@", "docs/a.md:3",
                "-w", "feature", "group", "-w", "набор*", "фич*", "-r", "feature", "view"]


@pytest.fixture
def project(tmp_path):
    p = tmp_path / "proj"
    (p / "docs").mkdir(parents=True)
    subprocess.run([*GIT, "-C", str(p), "init", "-q"], check=True, capture_output=True)
    return p


@pytest.fixture
def terms(project):
    """Run terms in PROJECT (or cwd=) as Claude session SESSION, colour off unless asked."""
    def run(*args, cwd=None, stdin="", colour=False, extra=None):
        env = {**os.environ, "NO_COLOR": "1", "CLAUDE_CODE_SESSION_ID": SESSION,
               "CLAUDE_CONFIG_DIR": str(project.parent / "claude-home"), **(extra or {})}
        env.pop("COLUMNS", None)
        if not (extra or {}).get("CLAUDECODE"):
            env.pop("CLAUDECODE", None)
        if colour:
            del env["NO_COLOR"]
        return subprocess.run([sys.executable, str(SCRIPTS / "terms"), *args], cwd=str(cwd or project),
                              input=stdin, text=True, capture_output=True, timeout=30, env=env)
    return run


def shared(project):
    return json.loads((project / ".claude" / "terms.json").read_text())


def local(project):
    return json.loads((project / ".claude" / "terms.local.json").read_text())


def stored(project):
    """The entries as one list, numbered, each word with its sightings, as `terms` loads them."""
    ids, sightings = local(project)["ids"], local(project)["sightings"]
    entries = [{**e, "id": ids[key], "words": {w: sightings.get(w, []) for w in e["words"]}}
               for key, e in shared(project)["entries"].items()]
    return sorted(entries, key=lambda e: e["id"])


def test_propose_notes_the_message_the_term_was_coined_in_and_keeps_it_in_the_shared_list(terms, project):
    folder = project.parent / "claude-home" / "projects" / "-tmp-proj"
    folder.mkdir(parents=True)
    lines = [
        {"type": "user", "uuid": "u1", "sessionId": SESSION, "message": {"content": "[M4] The pop-up and the hover summary are the same thing"}},
        {"type": "assistant", "uuid": "a1", "sessionId": SESSION, "message": {"content": [{"type": "tool_use", "id": "t1", "name": "Bash", "input": {}}]}},
        {"type": "user", "uuid": "u2", "sessionId": SESSION, "message": {"content": [{"type": "tool_result", "tool_use_id": "t1"}]}},
    ]
    (folder / f"{SESSION}.jsonl").write_text("".join(json.dumps(x) + "\n" for x in lines))
    assert terms("propose", "The card over a word", "-w", "pop-up", "-w", "hover summary", "-r", "hover card").returncode == 0
    origin = {"session": SESSION, "message": "u1", "gist": "The pop-up and the hover summary are the same thing"}
    assert shared(project)["entries"]["hover card"]["origin"] == origin
    assert terms("1", "hover card").returncode == 0
    assert shared(project)["entries"]["hover card"]["origin"] == origin


def test_propose_lists_an_open_entry_with_its_recommendation_and_sighting_counts(terms):
    assert terms(*FEATURE_VIEW).stdout == "T1 proposed: feature view\n"
    row = terms().stdout.splitlines()[2]
    assert row.split()[:4] == ["T1", "open", "feature", "view"]
    assert "feature set 1" in row


def test_every_word_keeps_where_it_was_seen_with_date_and_session(terms, project):
    terms(*FEATURE_VIEW)
    words = stored(project)[0]["words"]
    assert [s["where"] for s in words["feature set"]] == ["docs/a.md:3"]
    assert words["feature group"][0]["where"] == "conversation"
    assert words["feature group"][0]["session"] == SESSION
    assert re.fullmatch(r"\d{4}-\d\d-\d\d", words["feature group"][0]["date"])
    assert "docs/a.md:3" in terms("1").stdout


def test_settling_retires_the_other_words(terms):
    terms(*FEATURE_VIEW)
    assert terms("T1", "feature", "view").stdout == \
        "T1 settled: feature view (retired: feature set, feature group, набор* фич*)\n"
    assert "term:  feature view" in terms("show", "feature", "view").stdout


def test_check_reports_retired_words_in_prose_only_and_records_them(terms, project):
    terms(*FEATURE_VIEW)
    terms("1", "feature", "view")
    (project / "docs" / "b.md").write_text(
        "A feature view is fine.\nEach Feature  Set is built.\nНабора фич нет.\n"
        "```\nfeature set in code\n```\n> a feature group, quoted\nThe word `feature set`.\n")
    result = terms("check", "docs/b.md")
    assert result.returncode == 1
    assert result.stdout.splitlines() == ["docs/b.md:2: 'Feature  Set' -> 'feature view' (T1)",
                                          "docs/b.md:3: 'Набора фич' -> 'feature view' (T1)"]
    words = stored(project)[0]["words"]
    assert "docs/b.md:2" in [s["where"] for s in words["feature set"]]
    assert [s["where"] for s in words["набор* фич*"]] == ["conversation", "docs/b.md:3"]


def test_check_dry_run_records_nothing_and_a_clean_file_passes(terms, project):
    terms(*FEATURE_VIEW)
    terms("1", "feature", "view")
    (project / "docs" / "b.md").write_text("one feature set\n")
    before = stored(project)
    assert terms("check", "-n", "docs/b.md").returncode == 1
    assert stored(project) == before
    (project / "docs" / "c.md").write_text("one feature view\n")
    assert terms("check", "docs/c.md").returncode == 0


def test_a_retired_word_inside_a_settled_term_is_not_flagged(terms):
    terms("propose", "what", "a", "user", "looks", "at", "-w", "view", "-w", "screen", "-r", "page")
    terms(*FEATURE_VIEW)
    terms("1", "page")
    terms("2", "feature", "view")
    assert terms("check", "-n", "-", stdin="Open the feature view.\n").returncode == 0
    assert terms("check", "-n", "-", stdin="Open the view.\n").stdout == "-:1: 'view' -> 'page' (T1)\n"


def test_a_sighting_of_the_same_place_is_kept_once(terms, project):
    terms(*FEATURE_VIEW)
    terms("seen", "feature", "set", "@", "docs/a.md:3")
    terms("seen", "Набора", "фич", "@", "conversation")
    terms("seen", "набор", "фич")
    words = stored(project)[0]["words"]
    assert len(words["feature set"]) == 1
    assert len(words["набор* фич*"]) == 1


def test_alias_adds_a_word_to_a_settled_term(terms, project):
    terms(*FEATURE_VIEW)
    terms("1", "feature", "view")
    assert terms("alias", "feature", "view", "-w", "FS", "set", "@", "docs/z.md:9").returncode == 0
    assert stored(project)[0]["words"]["FS set"][0]["where"] == "docs/z.md:9"
    assert terms("check", "-n", "-", stdin="an fs set\n").returncode == 1


def test_unalias_removes_a_retired_word_and_its_sightings_so_the_check_stops_flagging_it(terms, project):
    terms("propose", "x", "-w", "sync", "-w", "glossary", "sync", "-r", "glossary", "sync")
    terms("1", "glossary", "sync")
    terms("alias", "1", "-w", "Sync", "@", "docs/a.md:2")
    terms("seen", "glossary", "sync", "@", "docs/a.md:1")
    before = local(project)["sightings"]
    assert {"sync", "Sync"} <= set(before)
    assert terms("check", "-n", "-", stdin="run sync\n").returncode == 1
    assert terms("unalias", "glossary", "sync", "-w", "SYNC").stdout == "T1 words: glossary sync\n"
    assert local(project)["sightings"] == {w: s for w, s in before.items() if w not in ("sync", "Sync")}
    assert terms("check", "-n", "-", stdin="run sync\n").returncode == 0
    assert terms("propose", "y", "-w", "sync").returncode == 0


def test_unalias_takes_two_case_spellings_of_one_word_in_one_call(terms, project):
    terms("propose", "x", "-w", "sync", "-w", "glossary", "sync")
    terms("alias", "1", "-w", "Sync")
    assert terms("unalias", "1", "-w", "sync", "-w", "Sync").stdout == "T1 words: glossary sync\n"


def test_unalias_matches_the_stored_word_not_a_form_its_wildcard_takes(terms, project):
    terms(*FEATURE_VIEW)
    assert "not a word of T1" in terms("unalias", "1", "-w", "набора", "фич").stderr
    assert terms("unalias", "1", "-w", "набор*", "фич*").returncode == 0
    assert list(stored(project)[0]["words"]) == ["feature set", "feature group"]


def test_unalias_keeps_the_settled_term_and_the_last_word_and_changes_nothing_on_refusal(terms, project):
    terms("propose", "x", "-w", "lens", "-w", "glass")
    terms("1", "glass")
    before = stored(project)
    assert "is the term of T1: terms reopen 1 first" in terms("unalias", "1", "-w", "lens", "-w", "glass").stderr
    assert stored(project) == before
    terms("unalias", "1", "-w", "lens")
    terms("reopen", "1")
    assert "no words left: terms rm 1" in terms("unalias", "1", "-w", "glass").stderr


def test_settling_warns_when_it_retires_single_words_and_names_them(terms):
    terms("propose", "x", "-w", "export", "-w", "sync", "-w", "glossary", "sync")
    settled, warning = terms("1", "glossary", "sync").stdout.splitlines()
    assert settled == "T1 settled: glossary sync (retired: export, sync)"
    assert warning.startswith("warning: T1 retires single words (export, sync)")
    assert "terms unalias 1 -w WORD" in warning
    terms(*FEATURE_VIEW)
    assert "warning" not in terms("2", "feature", "view").stdout


def test_a_word_belongs_to_one_entry_and_a_term_to_one_entry(terms):
    terms(*FEATURE_VIEW)
    assert "already a word of T1" in terms("propose", "x", "-w", "Feature", "Set").stderr
    terms("1", "feature", "view")
    terms("propose", "y", "-w", "lens")
    assert "already the term of T1" in terms("2", "feature", "view").stderr
    assert "a word of T1" in terms("2", "feature", "group").stderr


def test_dismissed_entries_leave_the_list_but_keep_their_words_and_number(terms):
    terms(*FEATURE_VIEW)
    assert terms("rm", "1").stdout == "T1 dismissed\n"
    assert terms("count").stdout == "0\n"
    assert "1 dismissed" in terms().stdout
    assert "already a word of T1 (dismissed)" in terms("propose", "x", "-w", "feature", "group").stderr
    assert terms("propose", "y", "-w", "lens").stdout.startswith("T2 ")


def test_reopen_turns_the_term_back_into_the_recommendation(terms):
    terms("propose", "x", "-w", "lens", "-w", "glass")
    terms("1", "glass")
    assert "terms reopen 1 first" in terms("1", "lens").stderr
    assert terms("reopen", "1").stdout == "T1 open again\n"
    assert "rec:   glass" in terms("1").stdout
    assert terms("1", "lens").stdout.startswith("T1 settled: lens (retired: glass)\n")


def test_n_walks_open_entries_oldest_first(terms):
    terms("propose", "x", "-w", "lens", "-w", "glass")
    terms("propose", "y", "-w", "cup", "-w", "mug")
    assert terms("n").stdout.startswith("T1 open")
    out = terms("n", "glass").stdout
    assert out.startswith("T1 settled: glass") and "\nT2 open" in out
    assert "no open entries left" in terms("n", "mug").stdout


@pytest.mark.parametrize("args, message", [
    (["propose", "x"], "propose needs"),
    (["propose", "x", "@", "a.md:1"], "@ WHERE follows a word"),
    (["propose", "x", "-w"], "-w needs a word"),
    (["7"], "no entry T7"),
    (["show", "nothing"], "no settled term"),
    (["seen", "pipeline"], "not a known word"),
    (["unalias", "1"], "unalias needs"),
    (["unalias", "1", "-w", "x", "@", "a.md:1"], "unalias needs"),
    (["unalias", "1", "-w", "x", "@"], "unalias needs"),
    (["unalias", "1", "-w", "x", "-r", "y"], "unalias needs"),
    (["unalias", "1", "-w", "x", "--rec", "y"], "unalias needs"),
    (["check"], "check needs files"),
    (["frobnicate"], "unknown command"),
])
def test_usage_errors_name_the_problem(terms, args, message):
    result = terms(*args)
    assert result.returncode != 0 and message in result.stderr


def test_subdirectories_and_worktrees_share_one_list_that_git_ignores(terms, project, tmp_path):
    subprocess.run([*GIT, "-C", str(project), "commit", "-q", "--allow-empty", "-m", "init"],
                   check=True, capture_output=True)
    worktree = tmp_path / "wt"
    subprocess.run([*GIT, "-C", str(project), "worktree", "add", "-b", "wt", str(worktree)],
                   check=True, capture_output=True)
    terms(*FEATURE_VIEW, cwd=project / "docs")
    terms("propose", "y", "-w", "lens", cwd=worktree)
    assert terms("count", cwd=worktree).stdout == "2\n"
    assert terms("path", cwd=worktree).stdout == f"{project / '.claude' / 'terms.json'}\n"
    excluded = (project / ".git" / "info" / "exclude").read_text().splitlines()
    assert excluded.count("/.claude/terms.json") == 1 and excluded.count("/.claude/terms.local.json") == 1
    status = subprocess.run(["git", "-C", str(project), "status", "--porcelain"], capture_output=True, text=True)
    assert "terms" not in status.stdout


def payload(project):
    return json.dumps({"workspace": {"project_dir": str(project)}, "session_id": SESSION})


def test_statusline_counts_the_payload_project_yellow_when_open_dim_at_zero(terms, project, tmp_path):
    assert terms("statusline", cwd=tmp_path, stdin=payload(project), colour=True).stdout == "\033[2mterms:0\033[0m\n"
    terms(*FEATURE_VIEW)
    assert terms("statusline", cwd=tmp_path, stdin=payload(project), colour=True).stdout == "\033[33mterms:1\033[0m\n"


def test_statusline_appends_the_count_to_another_status_line(terms, project, tmp_path):
    terms(*FEATURE_VIEW)
    inner = tmp_path / "inner.sh"
    inner.write_text("#!/bin/sh\ncat > /dev/null\nprintf 'model | proj\\nbar\\n'\n")
    inner.chmod(inner.stat().st_mode | stat.S_IEXEC)
    assert terms("statusline", str(inner), stdin=payload(project)).stdout == "model | proj  terms:1\nbar\n"


def transcript(path, project, *turns):
    """A transcript of (prompt, reply) turns; a reply can be split over tool calls as a list."""
    lines = [{"type": "user", "cwd": str(project), "message": {"content": "hi"}}]
    for prompt, reply in turns:
        lines.append({"type": "user", "message": {"content": prompt}})
        for i, text in enumerate(reply if isinstance(reply, list) else [reply]):
            if i:
                lines.append({"type": "user", "message": {"content": [{"type": "tool_result", "content": "ok"}]}})
            lines.append({"type": "assistant", "message": {"content": [{"type": "text", "text": text}]}})
    path.write_text("".join(json.dumps(x) + "\n" for x in lines))
    return path


def stop(terms, path, active=False):
    info = {"transcript_path": str(path), "session_id": SESSION, "cwd": "/", "stop_hook_active": active}
    return terms("hook", "stop", stdin=json.dumps(info))


def test_stop_hook_blocks_the_last_reply_for_retired_words_in_its_prose_and_records_them(terms, project, tmp_path):
    terms(*FEATURE_VIEW)
    terms("1", "feature", "view")
    path = transcript(tmp_path / "t.jsonl", project, ("q", "the feature group said"),
                      ("q", ["Each feature set grows,", "and so does a `feature group`."]))
    result = json.loads(stop(terms, path).stdout)
    assert result["decision"] == "block"
    assert "'feature set' -> 'feature view'" in result["reason"] and "group" not in result["reason"]
    sightings = stored(project)[0]["words"]["feature set"]
    assert {k: sightings[-1][k] for k in ("where", "session")} == {"where": "reply", "session": SESSION}


def test_stop_hook_lets_clean_replies_and_its_own_continuation_through(terms, project, tmp_path):
    terms(*FEATURE_VIEW)
    terms("1", "feature", "view")
    clean = transcript(tmp_path / "a.jsonl", project, ("q", "Each feature view grows."))
    assert stop(terms, clean).stdout == ""
    dirty = transcript(tmp_path / "b.jsonl", project, ("q", "Each feature set grows."))
    assert stop(terms, dirty, active=True).stdout == ""


def test_stop_hook_does_nothing_in_a_project_without_terms(terms, tmp_path):
    other = tmp_path / "other"
    other.mkdir()
    path = transcript(tmp_path / "t.jsonl", other, ("q", "Each feature set grows."))
    assert stop(terms, path).stdout == ""
    assert not (other / ".claude").exists()


def plugin_hook(event, under):
    """The script the hitm plugin's hooks.json runs on EVENT from the tool folder UNDER."""
    entries = json.loads((TOOLS / "hooks" / "hooks.json").read_text())["hooks"][event]
    [command] = [h["command"] for e in entries for h in e["hooks"] if f"/{under}" in h["command"]]
    return command.split('"')[1].replace("${CLAUDE_PLUGIN_ROOT}", str(TOOLS))


def session_start(home, project):
    script = plugin_hook("SessionStart", "terms/")
    env = {**os.environ, "HOME": str(home), "CLAUDE_PLUGIN_ROOT": str(TOOLS)}
    env.pop("TERMS_BIN_DIR", None)
    return subprocess.run(["bash", script], env=env, input=json.dumps({"cwd": str(project)}),
                          text=True, capture_output=True, timeout=30)


def test_session_start_hook_links_terms_and_injects_the_rule_and_the_terms(terms, project, tmp_path):
    home = tmp_path / "home"
    home.mkdir()
    terms(*FEATURE_VIEW)
    terms("1", "feature", "view")
    terms("propose", "y", "-w", "lens", "-w", "glass", "-r", "glass")
    result = session_start(home, project)
    assert result.returncode == 0
    assert (home / ".local" / "bin" / "terms").resolve() == (SCRIPTS / "terms").resolve()
    injected = json.loads(result.stdout)["hookSpecificOutput"]
    assert injected["hookEventName"] == "SessionStart"
    context = injected["additionalContext"]
    assert context.startswith((PLUGIN / "rule.md").read_text())
    assert "- **feature view** (T1): a named set of features Not: `feature set`, `feature group`, `набор* фич*`." in context
    assert "Open: T2 (rec `glass`)" in context


def test_session_start_hook_in_a_project_without_terms_says_so(tmp_path):
    home, empty = tmp_path / "home", tmp_path / "empty"
    home.mkdir()
    empty.mkdir()
    context = json.loads(session_start(home, empty).stdout)["hookSpecificOutput"]["additionalContext"]
    assert context.endswith("No terms in empty yet.\n")


@pytest.mark.parametrize("shell", ["bash", "zsh"])
def test_slash_terms_is_one_command_passing_quotes_as_text_and_errors_as_output(project, tmp_path, shell):
    """Claude Code pastes the /terms arguments into the skill's ```! block unescaped and
    evals it, so the block must keep them away from the shell. A worktree-isolated
    session refuses a compound command (`|| true`, `&&`, `;`), so the block is one
    command and errors exit 0 to reach the model."""
    if not shutil.which(shell):
        pytest.skip(f"no {shell}")
    home = tmp_path / "home"
    (home / ".local" / "bin").mkdir(parents=True)
    (home / ".local" / "bin" / "terms").symlink_to(SCRIPTS / "terms")
    block = re.search(r"```!\s*\n?([\s\S]*?)\n?```", (TOOLS / "skills" / "terms" / "SKILL.md").read_text()).group(1).strip()
    env = {**os.environ, "HOME": str(home), "CLAUDE_CODE_SESSION_ID": SESSION, "NO_COLOR": "1"}

    assert not re.search(r"\|\||&&|;", block)

    def slash(arguments):
        command = block.replace("$ARGUMENTS", arguments)
        result = subprocess.run([shell, "-c", f"eval {shlex.quote(command)}"], cwd=str(project), env=env,
                                text=True, capture_output=True, timeout=30)
        assert result.returncode == 0
        return result.stdout

    assert slash("propose what `ls` in $HOME? lists -w it's -w its") == "T1 proposed: what `ls` in $HOME? lists\n"
    assert slash("1 it's").startswith("T1 settled: it's (retired: its)\n")
    assert slash("frobnicate") == "terms: unknown command 'frobnicate' (terms -h for usage)\n"


def test_the_hitm_plugin_holds_terms_with_its_skill_and_hooks():
    # ADR 20261221-091349: one plugin over tools/, holding every tool.
    market = json.loads((REPO / ".claude-plugin" / "marketplace.json").read_text())
    [entry] = market["plugins"]
    assert (REPO / entry["source"]).resolve() == TOOLS
    manifest = json.loads((TOOLS / ".claude-plugin" / "plugin.json").read_text())
    assert manifest["name"] == entry["name"] == "hitm" and len(manifest["version"].split(".")) == 3
    assert (TOOLS / "skills" / "terms" / "SKILL.md").exists()
    assert Path(plugin_hook("Stop", "terms/")).resolve() == SCRIPTS / "terms"


def test_the_package_needs_places_at_the_version_its_folder_has():
    # ADR 20261221-091348: CI installs terms with pip, and places comes with it, from the
    # tag of the version tools/places/ holds.
    project = tomllib.loads((PLUGIN / "pyproject.toml").read_text())["project"]
    places = tomllib.loads((TOOLS / "places" / "pyproject.toml").read_text())["project"]
    [dependency] = project["dependencies"]
    assert dependency == (f"hitm-places @ git+https://github.com/Beaglefoot/hitm-ide.git"
                          f"@places-v{places['version']}#subdirectory=tools/places")


# --- the shared list and the local file -------------------------------------------

def git(project, *args):
    return subprocess.run([*GIT, "-C", str(project), *args], check=True, capture_output=True, text=True).stdout


def test_the_shared_list_is_keyed_by_term_without_numbers_or_sightings(terms, project):
    terms(*FEATURE_VIEW)
    terms("propose", "a lens", "-w", "lens", "-w", "glass", "-r", "lens")
    terms("1", "feature", "view")
    data = shared(project)
    assert list(data["entries"]) == ["feature view", "lens"]
    view = data["entries"]["feature view"]
    assert view["status"] == "settled" and view["words"] == ["feature set", "feature group", "набор* фич*", "feature view"]
    assert "id" not in view and "T1" not in (project / ".claude" / "terms.json").read_text()
    assert local(project)["ids"] == {"feature view": 1, "lens": 2}
    assert local(project)["sightings"]["feature set"][0]["where"] == "docs/a.md:3"


def test_a_list_in_the_old_single_file_keeps_its_numbers_and_sightings(terms, project):
    (project / ".claude").mkdir()
    (project / ".claude" / "terms.json").write_text(json.dumps({"project": str(project), "next_id": 8, "entries": [
        {"id": 7, "status": "settled", "idea": "i", "rec": "card", "term": "card", "created": "2026-01-01 10:00",
         "settled": "2026-01-02 10:00", "words": {"card": [], "pop-up": [{"where": "reply", "date": "d", "session": "s"}]}}]}))
    assert terms("show", "card").stdout.startswith("T7 settled")
    assert shared(project)["version"] == 2 and local(project)["next_id"] == 8
    assert stored(project)[0]["words"]["pop-up"][0]["where"] == "reply"


def test_entries_new_to_this_clone_get_the_next_numbers_oldest_first(terms, project):
    terms(*FEATURE_VIEW)
    data = shared(project)
    data["entries"]["zoom"] = {"status": "open", "idea": "z", "rec": "zoom", "words": ["zoom", "scale"], "created": "2026-02-02 10:00"}
    data["entries"]["alpha"] = {"status": "open", "idea": "a", "rec": "alpha", "words": ["alpha", "first"], "created": "2026-01-01 10:00"}
    (project / ".claude" / "terms.json").write_text(json.dumps(data))
    assert terms("show", "T2").stdout.splitlines()[1] == "idea:  a"
    assert local(project)["ids"]["zoom"] == 3 and terms("show", "T3").stdout.splitlines()[1] == "idea:  z"


def test_a_term_left_twice_by_a_merge_is_flagged(terms, project):
    terms(*FEATURE_VIEW)
    text = (project / ".claude" / "terms.json").read_text()
    entry = '"lens": {"status": "open", "idea": "l", "rec": "lens", "words": ["lens"]}'
    (project / ".claude" / "terms.json").write_text(text.replace('"entries": {', '"entries": {' + entry + ", " + entry + ", "))
    result = terms("count")
    assert result.returncode != 0 and "'lens' appears twice" in result.stderr


def test_share_lets_git_see_the_list_and_a_committed_list_stays_shared(terms, project, tmp_path):
    terms(*FEATURE_VIEW)
    assert terms("share").stdout == ".claude/terms.json is no longer excluded from git: commit it to share the term list\n"
    status = git(project, "status", "--porcelain", "--untracked-files=all")
    assert ".claude/terms.json" in status and "terms.local.json" not in status
    git(project, "add", ".claude/terms.json")
    git(project, "commit", "-q", "-m", "terms")
    clone = tmp_path / "clone"
    subprocess.run(["git", "clone", "-q", str(project), str(clone)], check=True, capture_output=True)
    terms("propose", "a lens", "-w", "lens", "-w", "glass", "-r", "lens", cwd=clone)
    assert "/.claude/terms.json" not in (clone / ".git" / "info" / "exclude").read_text()
    assert git(clone, "status", "--porcelain").strip() == "M .claude/terms.json"
    assert terms("share", cwd=clone).stdout == ".claude/terms.json is already in git\n"


def test_other_settings_in_the_shared_list_are_kept(terms, project):
    terms(*FEATURE_VIEW)
    data = shared(project)
    data["glossary"] = {"path": "docs/GLOSSARY.md"}
    (project / ".claude" / "terms.json").write_text(json.dumps(data))
    terms("1", "feature", "view")
    assert shared(project)["glossary"] == {"path": "docs/GLOSSARY.md"}


# --- glossary templates -----------------------------------------------------------------

def load_terms():
    """The terms tool as a module, for the parts no command reaches yet."""
    sys.path.insert(0, str(SCRIPTS))
    import terms_core
    return terms_core


T = load_terms()
CARD = {"term": "hover card", "idea": "The card over a term.", "retired": ["pop-up", "hover summary"]}
LENS = {"term": "lens", "idea": "A way to look.", "retired": []}


def settings(**changes):
    return {**T.GLOSSARY_DEFAULTS, **changes}


def test_the_default_glossary_writes_a_section_per_term_and_reads_it_back():
    text = T.write_glossary(None, settings(), [CARD, LENS])
    assert text == ("# Glossary\n\n## hover card\n\nThe card over a term.\n\nNot: `pop-up`, `hover summary`.\n\n"
                    "## lens\n\nA way to look.\n")
    assert T.read_glossary(text, settings()) == ([CARD, LENS], [])
    assert T.round_trip(text, settings()) == []


def test_an_idea_of_several_paragraphs_reads_back_whole():
    card = {**CARD, "idea": "The card over a term.\n\nIt opens after a pause."}
    text = T.write_glossary(None, settings(), [card])
    assert T.read_glossary(text, settings()) == ([card], [])


def test_a_team_table_round_trips_and_keeps_its_header_and_the_rest_of_the_file():
    team = settings(entry="| {term} | {idea} | {retired|; } |", after="|---|---|---|", between="\n")
    text = ("# Words we use\n\nKept by the docs team.\n\n| Term | Meaning | Avoid |\n|---|---|---|\n"
            "| hover card | The card over a term. | pop-up; hover summary |\n| lens | A way to look. |  |\n\n## History\n")
    assert T.round_trip(text, team) == []
    entries, _ = T.read_glossary(text, team)
    assert entries == [CARD, LENS]
    written = T.write_glossary(text, team, [LENS])
    assert written == text.replace("| hover card | The card over a term. | pop-up; hover summary |\n", "")


def test_entries_under_a_heading_stop_at_the_next_one():
    team = settings(entry="### {term}\n\n{idea}", after="## Terms", before="## Other")
    text = "# Handbook\n\n## Terms\n\n### lens\n\nA way to look.\n\n## Other\n\nNot terms.\n"
    assert T.read_glossary(text, team) == ([{"term": "lens", "idea": "A way to look.", "retired": []}], [])
    card = {**CARD, "retired": []}
    assert T.write_glossary(text, team, [card, LENS]) == (
        "# Handbook\n\n## Terms\n\n### hover card\n\nThe card over a term.\n\n### lens\n\nA way to look.\n\n"
        "## Other\n\nNot terms.\n")


def test_an_empty_glossary_section_gets_its_first_entries():
    assert T.write_glossary("# Glossary\n", settings(), [LENS]) == "# Glossary\n\n## lens\n\nA way to look.\n"
    team = settings(after="## Terms", before="## Other")
    assert T.write_glossary("## Terms\n\n## Other\n", team, [LENS]) == "## Terms\n\n## lens\n\nA way to look.\n\n## Other\n"


def test_an_entry_that_does_not_fit_is_named_by_its_line():
    text = "# Glossary\n\n## lens\n\nA way to look.\n\nAvoid: glass.\n\n## card\n\nA card.\n"
    entries, misfits = T.read_glossary(text, settings(entry="## {term}\n\n{idea}[\n\nNot: {retired}.]"))
    assert [e["term"] for e in entries] == ["lens", "card"] and misfits == []
    assert entries[0]["idea"] == "A way to look.\n\nAvoid: glass."
    _, misfits = T.read_glossary("# Glossary\n\n- **lens** a way\n", settings(entry="- **{term}**: {idea}"))
    assert misfits == [(3, "does not fit the template: '- **lens** a way'")]


def test_uneven_spacing_between_entries_stops_the_round_trip():
    text = "# Glossary\n\n## a\n\nx\n\n\n## b\n\ny\n"
    assert T.round_trip(text, settings()) == [(3, "is followed by '\\n\\n\\n', not '\\n\\n'")]


def test_a_template_without_fixed_text_first_splits_entries_by_the_text_between():
    team = settings(entry="{term} — {idea}", after="", between="\n")
    text = "hover card — The card over a term.\nlens — A way to look.\n"
    assert [e["term"] for e in T.read_glossary(text, team)[0]] == ["hover card", "lens"]
    assert T.round_trip(text, team) == []


@pytest.mark.parametrize("template, message", [
    ("## {idea}", "needs {term}"),
    ("[## {term}]", "needs {term}"),
    ("## {term} {term}", "appears twice"),
    ("## {name}", "unknown field {name}"),
    ("## {term|, }", "only {retired} takes a separator"),
    ("## {term} [{idea}", "is not closed"),
    ("## {term}]", "closes no ["),
])
def test_a_wrong_template_says_what_is_wrong(template, message):
    with pytest.raises(T.TemplateError, match=re.escape(message)):
        T.Template(template)


def test_brackets_and_braces_can_be_literal():
    template = T.Template("\\[{term}\\] \\{x\\}: {idea}")
    assert template.render(LENS) == "[lens] {x}: A way to look."
    assert template.read("[lens] {x}: A way to look.") == LENS


def test_a_missing_anchor_line_is_reported():
    assert T.round_trip("# Words\n", settings(after="## Terms")) == [
        (0, "the glossary has no line '## Terms' for the entries to follow")]


def test_text_before_the_first_entry_is_the_files_own_whatever_its_title():
    text = "# Words of the team\n\nRead this first.\n\n## lens\n\nA way to look.\n"
    assert T.read_glossary(text, settings()) == ([LENS], [])
    assert T.round_trip(text, settings()) == []
    assert T.write_glossary(text, settings(), [CARD, LENS]).startswith("# Words of the team\n\nRead this first.\n\n## hover card")
    assert T.write_glossary("Just an intro.\n", settings(), [LENS]) == "Just an intro.\n\n## lens\n\nA way to look.\n"


# --- glossary sync ----------------------------------------------------------------------

def configure(project, **changes):
    """Glossary settings in the shared list, as terms glossary analyze saves them."""
    data = shared(project)
    data["glossary"] = {**T.GLOSSARY_DEFAULTS, **changes}
    (project / ".claude" / "terms.json").write_text(json.dumps(data))


def settled(terms, idea, term, *retired):
    """Propose and settle a term through the CLI."""
    words = [x for w in (term, *retired) for x in ("-w", w)]
    n = terms("propose", idea, *words, "-r", term).stdout.split()[0][1:]
    terms(n, term)
    return n


def test_sync_creates_the_glossary_and_then_agrees(terms, project):
    settled(terms, "The card over a term.", "hover card", "pop-up")
    settled(terms, "A way to look.", "lens")
    result = terms("glossary", "sync")
    assert result.returncode == 0 and result.stdout == (
        "GLOSSARY.md: added hover card; added lens\nCLAUDE.md now imports GLOSSARY.md\n")
    assert (project / "GLOSSARY.md").read_text() == (
        "# Glossary\n\n## hover card\n\nThe card over a term.\n\nNot: `pop-up`.\n\n## lens\n\nA way to look.\n")
    assert shared(project)["glossary"]["entry"] == T.GLOSSARY_DEFAULTS["entry"]
    assert terms("glossary", "sync").stdout == "GLOSSARY.md and terms.json agree\n"


GLOSSARY_IMPORT = ("The project's terms, one name for each idea: use them in code, docs and replies. "
                   "To change one, edit GLOSSARY.md.\n\n@GLOSSARY.md\n")
GLOSSARY_POINTER = ("The project's terms, one name for each idea, are defined in GLOSSARY.md: "
                    "use them in code, docs and replies, and edit that file to change one.\n")


def test_the_sync_that_creates_the_glossary_has_claude_md_import_it_once(terms, project):
    (project / "CLAUDE.md").write_text("# Rules\n")
    (project / "AGENTS.md").write_text("# Agents\n")
    settled(terms, "A way to look.", "lens")
    out = terms("glossary", "sync").stdout
    assert "CLAUDE.md now imports GLOSSARY.md\nAGENTS.md now points to GLOSSARY.md\n" in out
    assert (project / "CLAUDE.md").read_text() == "# Rules\n\n" + GLOSSARY_IMPORT
    assert (project / "AGENTS.md").read_text() == "# Agents\n\n" + GLOSSARY_POINTER
    (project / "CLAUDE.md").write_text("# Rules\n")  # someone took it out
    settled(terms, "The card over a term.", "hover card")  # syncs again, quietly
    assert "now imports" not in terms("glossary", "sync").stdout
    assert (project / "CLAUDE.md").read_text() == "# Rules\n"


@pytest.mark.parametrize("where, text", [
    ("CLAUDE.md", "Terms: @./GLOSSARY.md\n"),
    (".claude/CLAUDE.md", "@../GLOSSARY.md\n"),
])
def test_sync_keeps_a_glossary_import_already_there(terms, project, where, text):
    (project / where).parent.mkdir(exist_ok=True)
    (project / where).write_text(text)
    settled(terms, "A way to look.", "lens")
    assert "now imports" not in terms("glossary", "sync").stdout
    assert (project / where).read_text() == text
    assert where == "CLAUDE.md" or not (project / "CLAUDE.md").exists()


def test_sync_imports_from_dot_claude_when_only_it_has_claude_md(terms, project):
    (project / ".claude").mkdir(exist_ok=True)
    (project / ".claude" / "CLAUDE.md").write_text("Rules.\n")
    settled(terms, "A way to look.", "lens")
    terms("glossary", "analyze", "docs/TERMS.md")
    assert ".claude/CLAUDE.md now imports docs/TERMS.md" in terms("glossary", "sync").stdout
    assert (project / ".claude" / "CLAUDE.md").read_text().endswith("\n\n@../docs/TERMS.md\n")
    assert not (project / "CLAUDE.md").exists()


def test_analyze_adopting_a_glossary_has_claude_md_import_it(terms, project):
    (project / "GLOSSARY.md").write_text("Words\n\n* zeta: last\n* alpha: first\n")
    given = '{"entry": "* {term}: {idea}", "between": "\\n"}'
    out = terms("glossary", "analyze", "--settings", "-", "--yes", stdin=given).stdout
    assert "CLAUDE.md now imports GLOSSARY.md" in out and out.endswith("Next: terms glossary sync\n")
    assert (project / "CLAUDE.md").read_text() == GLOSSARY_IMPORT
    (project / "CLAUDE.md").unlink()
    (project / "GLOSSARY.md").write_text("Words\n\n- zeta: last\n- alpha: first\n")  # the style changed
    given = '{"entry": "- {term}: {idea}", "between": "\\n"}'
    out = terms("glossary", "analyze", "--settings", "-", "--yes", stdin=given).stdout
    assert "Saved to" in out
    assert "now imports" not in out and not (project / "CLAUDE.md").exists()


def test_unalias_takes_the_word_out_of_a_synced_glossary(terms, project):
    settled(terms, "Keeping them in step.", "glossary sync", "export", "sync")
    terms("glossary", "sync")
    assert "Not: `export`, `sync`." in (project / "GLOSSARY.md").read_text()
    assert terms("unalias", "1", "-w", "sync").returncode == 0
    assert "Not: `export`." in (project / "GLOSSARY.md").read_text()
    assert terms("glossary", "sync").stdout == "GLOSSARY.md and terms.json agree\n"


def test_a_first_sync_merges_both_sides_and_stops_at_differences(terms, project):
    settled(terms, "The card over a term.", "hover card", "pop-up")
    settled(terms, "A way to look.", "lens")
    settled(terms, "Where it all runs.", "engine")
    configure(project)
    (project / "GLOSSARY.md").write_text(
        "# Our words\n\n## engine\n\nWhere it all runs.\n\n## hover card\n\nA small floating card.\n\n"
        "## widget\n\nA piece of the screen.\n\nNot: `gadget`.\n")
    result = terms("glossary", "sync")
    assert result.returncode == 1
    assert "GLOSSARY.md: added lens\n" in result.stdout
    assert "terms.json: added T4 widget\n" in result.stdout
    assert "conflict on 'hover card': terms.json and GLOSSARY.md define it differently, and were never synced" in result.stdout
    text = (project / "GLOSSARY.md").read_text()
    assert text.index("## hover card") < text.index("## lens") < text.index("## widget")
    assert "A small floating card." in text
    assert terms("show", "widget").stdout.splitlines()[1] == "idea:  A piece of the screen."
    result = terms("glossary", "sync", "--take", "glossary", "hover", "card")
    assert result.returncode == 0 and result.stdout == "terms.json: updated T1 hover card\n"
    assert terms("show", "hover card").stdout.splitlines()[1] == "idea:  A small floating card."


def test_after_a_sync_the_side_that_changed_wins(terms, project):
    n = settled(terms, "The card over a term.", "hover card", "pop-up")
    terms("glossary", "sync")
    path = project / "GLOSSARY.md"
    path.write_text(path.read_text().replace("The card over a term.", "The card shown over a term."))
    assert terms("glossary", "sync").stdout == "terms.json: updated T1 hover card\n"
    terms("edit", n, "The card that opens over a term.")
    assert "The card that opens over a term." in path.read_text()
    path.write_text(path.read_text().replace("The card that opens", "A card that opens"))
    terms("edit", n, "The card that pops over a term.")
    result = terms("glossary", "sync")
    assert result.returncode == 1 and "conflict on 'hover card': terms.json and GLOSSARY.md both changed it since the last sync" in result.stdout


def test_a_term_removed_from_the_glossary_is_dismissed_only_when_asked(terms, project):
    settled(terms, "The card over a term.", "hover card")
    settled(terms, "A way to look.", "lens")
    terms("glossary", "sync")
    path = project / "GLOSSARY.md"
    path.write_text(path.read_text().replace("## lens\n\nA way to look.\n", "").rstrip("\n") + "\n")
    result = terms("glossary", "sync")
    assert result.returncode == 1 and "conflict on 'lens': GLOSSARY.md no longer has it, but terms.json does" in result.stdout
    assert terms("glossary", "sync", "--take", "glossary").stdout == "terms.json: dismissed T2 lens\n"


def test_a_glossary_entry_for_a_retired_word_is_a_conflict(terms, project):
    settled(terms, "The card over a term.", "hover card", "pop-up")
    configure(project)
    (project / "GLOSSARY.md").write_text("# Glossary\n\n## pop-up\n\nA card.\n")
    result = terms("glossary", "sync")
    assert result.stdout.startswith("GLOSSARY.md: added hover card\n")
    assert "conflict on 'pop-up': GLOSSARY.md defines it, but terms.json retires the word for 'hover card' (T1)" in result.stdout
    assert "remove a retired word from GLOSSARY.md: terms glossary sync --take terms TERM" in result.stdout
    assert "keep one side" not in result.stdout
    result = terms("glossary", "sync", "--take", "glossary")
    assert result.returncode == 1 and "conflict on 'pop-up':" in result.stdout and "## pop-up" in (project / "GLOSSARY.md").read_text()
    assert terms("glossary", "sync", "--take", "terms").stdout == "GLOSSARY.md: removed pop-up\n"
    assert "## pop-up" not in (project / "GLOSSARY.md").read_text()


@pytest.mark.parametrize("text", ["Glossary\n\n* lens - a way to look\n",
                                  "# Glossary\n\n| lens | a way to look |\n\n## History\n\nSince 2020.\n"])
def test_a_glossary_terms_did_not_write_is_left_alone_until_analyzed(terms, project, text):
    settled(terms, "A way to look.", "lens")
    (project / "GLOSSARY.md").write_text(text)
    result = terms("glossary", "sync")
    assert result.returncode != 0 and "Run terms glossary analyze" in result.stderr
    assert (project / "GLOSSARY.md").read_text() == text
    assert "glossary" not in shared(project)


def test_fields_the_glossary_has_no_place_for_stay_in_the_list(terms, project):
    settled(terms, "The card over a term.", "hover card", "pop-up")
    configure(project, entry="| {term} | {idea} |", after="|---|---|", between="\n")
    (project / "GLOSSARY.md").write_text("| Term | Meaning |\n|---|---|\n| lens | A way to look. |\n")
    assert terms("glossary", "sync").stdout == "GLOSSARY.md: added hover card\nterms.json: added T2 lens\n"
    assert (project / "GLOSSARY.md").read_text() == (
        "| Term | Meaning |\n|---|---|\n| hover card | The card over a term. |\n| lens | A way to look. |\n")
    assert "pop-up" in shared(project)["entries"]["hover card"]["words"]


# --- glossary analyze -------------------------------------------------------------------

RU = "# Словарь\n\nТермины по-английски.\n\n**feature view** — набор фич\n**grid** — сетка параметров\n"
RU_SETTINGS = json.dumps({"entry": "**{term}** — {idea}", "between": "\n"}, ensure_ascii=False)


def fake_claude(tmp_path, *answers):
    """A `claude` on PATH that gives ANSWERS in turn and keeps each prompt it got."""
    bin_ = tmp_path / "bin"
    bin_.mkdir(exist_ok=True)
    for i, answer in enumerate(answers):
        (tmp_path / f"answer{i}").write_text(answer)
    script = bin_ / "claude"
    script.write_text(f"""#!/bin/sh
n=$(ls {tmp_path} | grep -c '^prompt')
cat > {tmp_path}/prompt$n
cat {tmp_path}/answer$n
""")
    script.chmod(0o755)
    return {"PATH": f"{bin_}{os.pathsep}{os.environ['PATH']}"}


def test_analyze_without_a_glossary_takes_the_default_form(terms, project):
    result = terms("glossary", "analyze", "docs/new/TERMS.md")
    assert result.returncode == 0 and "docs/new/TERMS.md does not exist yet" in result.stdout
    assert shared(project)["glossary"] == {**T.GLOSSARY_DEFAULTS, "path": "docs/new/TERMS.md"}
    settled(terms, "A way to look.", "lens")
    assert terms("glossary", "sync").stdout == (
        "docs/new/TERMS.md: added lens\nCLAUDE.md now imports docs/new/TERMS.md\n")
    result = terms("glossary", "analyze", "../GLOSSARY.md")
    assert result.returncode == 1 and "../GLOSSARY.md is outside the project" in result.stderr


def test_analyze_asks_claude_until_the_settings_read_the_file_back(terms, project, tmp_path):
    (project / "GLOSSARY.md").write_text(RU)
    wrong = json.dumps({"entry": "**{term}** - {idea}", "between": "\n"})
    env = fake_claude(tmp_path, "Here they are:\n```json\n" + wrong + "\n```", RU_SETTINGS)
    result = terms("glossary", "analyze", "--yes", extra=env)
    assert result.returncode == 0, result.stderr
    assert "these settings read 2 entries and write the file back unchanged" in result.stdout
    assert "  - feature view: набор фич" in result.stdout
    retry = (tmp_path / "prompt1").read_text()
    assert "does not fit the template: '**feature view** — набор фич'" in retry and RU in retry
    assert shared(project)["glossary"] == {"path": "GLOSSARY.md", "entry": "**{term}** — {idea}",
                                           "between": "\n", "after": "", "before": "", "order": "term"}
    settled(terms, "A way to look.", "lens")
    assert "GLOSSARY.md: added lens" in terms("glossary", "sync").stdout
    assert (project / "GLOSSARY.md").read_text().endswith("**grid** — сетка параметров\n**lens** — A way to look.\n")


def test_analyze_gives_up_after_three_tries(terms, project, tmp_path):
    (project / "GLOSSARY.md").write_text(RU)
    env = fake_claude(tmp_path, "no idea", '{"entry": "{idea}"}', '{"entry": "* {term}", "between": "\\n"}')
    result = terms("glossary", "analyze", "--yes", extra=env)
    assert result.returncode == 1 and "no settings that fit GLOSSARY.md after 3 tries" in result.stderr
    assert "needs {term}" in (tmp_path / "prompt2").read_text()
    assert "these settings read no entries" in result.stderr
    assert not (project / ".claude" / "terms.json").exists()


def test_analyze_keeps_settings_unsaved_until_confirmed(terms, project):
    (project / "GLOSSARY.md").write_text("Words\n\n* zeta: last\n* alpha: first\n")
    given = '{"entry": "* {term}: {idea}", "between": "\\n"}'
    result = terms("glossary", "analyze", "--settings", "-", stdin=given)
    assert result.stdout.endswith("Not saved. To save them, run it again with --yes.\n")
    assert not (project / ".claude" / "terms.json").exists() or "glossary" not in shared(project)
    terms("glossary", "analyze", "--settings", "-", "--yes", stdin=given)
    assert shared(project)["glossary"]["order"] == "end"
    result = terms("glossary", "analyze")
    assert result.stdout.startswith("GLOSSARY.md already fits the glossary settings (2 entries)")


def test_analyze_shows_where_given_settings_do_not_fit(terms, project):
    (project / "GLOSSARY.md").write_text(RU)
    result = terms("glossary", "analyze", "--settings", "-", stdin='{"entry": "**{term}** - {idea}", "between": "\\n"}')
    assert result.returncode == 1
    assert "GLOSSARY.md:5: does not fit the template: '**feature view** — набор фич'" in result.stderr
    result = terms("glossary", "analyze", "--settings", "-", stdin='{"entry": "x", "colour": "red"}')
    assert result.returncode == 1 and "unknown settings: colour" in result.stderr


def test_inside_claude_code_analyze_leaves_the_settings_to_the_session(terms, project, tmp_path):
    (project / "GLOSSARY.md").write_text(RU)
    result = terms("glossary", "analyze", extra={**fake_claude(tmp_path, RU_SETTINGS), "CLAUDECODE": "1"})
    assert "Inside Claude Code the session writes the settings" in result.stdout and "{retired|SEP}" in result.stdout
    assert not (tmp_path / "prompt0").exists()


def test_analyze_takes_no_entries_only_with_the_default_settings(terms, project):
    (project / "GLOSSARY.md").write_text("# Glossary\n\nOur words.\n")
    odd = json.dumps({**T.NO_ENTRIES, "after": "Our words."})
    result = terms("glossary", "analyze", "--settings", "-", stdin=odd)
    assert result.returncode == 1 and "these settings read no entries" in result.stderr
    result = terms("glossary", "analyze", "--settings", "-", "--yes", stdin=json.dumps(T.NO_ENTRIES))
    assert "read no entries" in result.stdout and "No entries yet" in result.stdout
    settled(terms, "A way to look.", "lens")
    terms("glossary", "sync")
    assert (project / "GLOSSARY.md").read_text() == "# Glossary\n\nOur words.\n\n## lens\n\nA way to look.\n"


def test_analyze_says_when_the_file_is_not_a_glossary(terms, project, tmp_path):
    (project / "GLOSSARY.md").write_text("## Ticket\n\nWe should write a glossary.\n")
    env = fake_claude(tmp_path, '{"not_a_glossary": "It is a ticket asking for one."}')
    result = terms("glossary", "analyze", "--yes", extra=env)
    assert result.returncode == 1 and "does not look like a glossary: It is a ticket asking for one." in result.stderr
    assert not (project / ".claude" / "terms.json").exists()


def test_sync_refuses_settings_that_read_no_entries(terms, project):
    settled(terms, "A way to look.", "lens")
    configure(project, entry="**{term}** — {idea}", between="\n")
    text = "# Glossary\n\n- **lens**: A way to look.\n"
    (project / "GLOSSARY.md").write_text(text)
    result = terms("glossary", "sync")
    assert result.returncode == 1 and "they read no entries from it" in result.stderr
    assert (project / "GLOSSARY.md").read_text() == text


def test_sync_refuses_when_the_entries_synced_before_are_gone(terms, project):
    settled(terms, "A way to look.", "lens")
    terms("glossary", "sync")
    text = "# Glossary\n\n- **lens**: A way to look.\n"
    (project / "GLOSSARY.md").write_text(text)
    result = terms("glossary", "sync")
    assert result.returncode == 1 and "has the style changed?" in result.stderr
    assert (project / "GLOSSARY.md").read_text() == text


def test_sync_in_a_terminal_names_the_term_and_spells_out_each_choice(project, tmp_path):
    import pty

    def terms_(*a):
        return subprocess.run([sys.executable, str(SCRIPTS / "terms"), *a], cwd=project,
                              capture_output=True, text=True, env={**os.environ, "NO_COLOR": "1"})

    n = terms_("propose", "The card over a term.", "-w", "hover card", "-r", "hover card").stdout.split()[0][1:]
    terms_(n, "hover", "card")
    configure(project)
    (project / "GLOSSARY.md").write_text("# Glossary\n\n## hover card\n\nA floating card.\n")
    leader, follower = pty.openpty()
    os.write(leader, b"x\ng\n")
    result = subprocess.run([sys.executable, str(SCRIPTS / "terms"), "glossary", "sync"], cwd=project,
                            stdin=follower, capture_output=True, text=True, timeout=30,
                            env={**os.environ, "NO_COLOR": "1"})
    os.close(follower)
    os.close(leader)
    out = result.stdout
    assert "Conflict on 'hover card': terms.json and GLOSSARY.md define it differently, and were never synced." in out
    assert "What should happen to 'hover card'?" in out
    assert "  t  keep terms.json's version of 'hover card' and write it into GLOSSARY.md" in out
    assert "  s  skip for now: nothing changes, and the next sync asks again" in out
    assert "'x' is not one of t/g/s." in out
    assert "terms.json: updated T1 hover card" in out and result.returncode == 0


# --- index and where ----------------------------------------------------------------

def index(project):
    """The index `places` keeps, with the terms provider's part where the tests look:
    each file's and each session's places as "hits", and its glossary record."""
    data = json.loads((project / ".claude" / "hitm" / "index.json").read_text())
    terms_part = data["providers"].get("terms", {})
    return {"files": {p: {**f, "hits": f["places"]["terms"]["hits"], "not_here": f["places"]["terms"]["key"]}
                      for p, f in data["files"].items()},
            "sessions": {s: {**v, "hits": v["places"]["terms"]} for s, v in data["sessions"].items()},
            "glossary": terms_part.get("state", {}).get("glossary", {})}


def test_where_lists_every_word_of_an_entry_in_prose_longest_first(terms, project):
    settled(terms, "The card over a term.", "hover card", "pop-up", "card")
    terms("propose", "A named set of features.", "-w", "feature", "view", "-w", "view", "-r", "feature view")
    (project / "docs" / "a.md").write_text(
        "A hover card, not a pop-up.\n\n```\npop-up in code\n```\n\nA card and a `pop-up`.\n> a pop-up quoted\n")
    (project / "README.md").write_text("The feature view; a view.\n")
    result = terms("where", "pop-up")
    assert result.returncode == 0
    lines = result.stdout.splitlines()
    assert lines[0] == "T1 hover card (settled): 3 places in 1 file"
    assert lines[1:] == ["docs/a.md:1: hover card", "docs/a.md:1: pop-up (retired)", "docs/a.md:7: card (retired)"]
    assert terms("where", "2").stdout.splitlines()[1:] == ["README.md:1: feature view", "README.md:1: view"]
    assert (project / ".git" / "info" / "exclude").read_text().count("/.claude/hitm/index.json") == 1


def test_index_reads_only_the_files_that_changed_and_starts_over_when_words_change(terms, project):
    settled(terms, "The card over a term.", "hover card", "pop-up")
    (project / "a.md").write_text("A pop-up.\n")
    (project / "b.md").write_text("Nothing here.\n")
    (project / ".gitignore").write_text("ignored.md\n")
    (project / "ignored.md").write_text("A pop-up.\n")
    assert terms("index").stdout == \
        ".claude/hitm/index.json: 2 Markdown and 0 code files (2 read), 1 places of the words of 1 entries\n"
    assert "0 read" in terms("index").stdout
    (project / "b.md").write_text("Another pop-up.\n")
    assert "(1 read), 2 places" in terms("index").stdout
    terms("alias", "1", "-w", "tooltip")
    assert "(2 read)" in terms("index").stdout
    assert index(project)["files"]["a.md"]["hits"] == [[1, 2, "pop-up", "pop-up"]]


def transcripts(project):
    """The folder Claude Code keeps the project's transcripts in, under the tests' CLAUDE_CONFIG_DIR."""
    folder = project.parent / "claude-home" / "projects" / re.sub(r"[^a-zA-Z0-9]", "-", os.path.realpath(project))
    folder.mkdir(parents=True, exist_ok=True)
    return folder


def said(who, uuid, content, **more):
    """A transcript line: the user's (a string, or blocks) or Claude's (blocks, a string for a text block)."""
    if who == "user":
        return json.dumps({"type": "user", "uuid": uuid, "timestamp": "2026-12-01T10:00:00Z", "message": {"content": content}, **more}) + "\n"
    blocks = [b if isinstance(b, dict) else {"type": "text", "text": b} for b in content]
    return json.dumps({"type": "assistant", "uuid": uuid, "message": {"content": blocks}, **more}) + "\n"


def test_where_lists_the_places_in_conversations_after_the_files_with_a_line_of_each(terms, project):
    settled(terms, "The card over a term.", "hover card", "pop-up")
    (project / "a.md").write_text("A pop-up.\n")
    (transcripts(project) / f"{SESSION}.jsonl").write_text("".join([
        said("user", "u1", "[M4] The pop-up shows too late"),
        said("assistant", "a1", [{"type": "tool_use", "id": "t1", "name": "Bash", "input": {"command": "grep pop-up"}}]),
        said("user", "u2", [{"type": "tool_result", "tool_use_id": "t1", "content": "a.md:1: A pop-up."}]),
        said("assistant", "a2", ["Hover cards wait 500 ms.\n\n```\npop-up in code\n```\nNot a `pop-up`."]),
        said("user", "u3", "<system-reminder>a pop-up</system-reminder>Make the hover card wait"),
        said("user", "u4", "<command-name>/dec</command-name><command-args>1 the hover card waits</command-args>"),
        said("user", "u5", "a reminder about a pop-up", isMeta=True),
        said("assistant", "a3", ["A subagent's pop-up"], isSidechain=True),
        said("user", "u6", "A pop-up copied by a fork", forkedFrom={"sessionId": "x", "messageUuid": "y"}),
        "not JSON, a pop-up\n", '{"type": "user", "uuid": "u7", "message": "a pop-up"}\n',
        said("assistant", "a4", [{"type": "text", "text": 5}]),
    ]))
    assert terms("where", "1").stdout.splitlines() == [
        "T1 hover card (settled): 1 places in 1 file, 4 places in 1 conversation",
        "a.md:1: pop-up (retired)",
        "aaaa1111 M4 (you): pop-up (retired): The pop-up shows too late",
        "aaaa1111 M4 (Claude): Hover cards (inflection of 'hover card'): Hover cards wait 500 ms.",
        "aaaa1111 M5 (you): hover card: Make the hover card wait",
        "aaaa1111 M5 (you): hover card: /dec 1 the hover card waits",
    ]
    assert "and 1 conversations (0 read), 4 places" in terms("index").stdout


def test_the_index_reads_only_what_a_transcript_added_and_drops_one_claude_code_deleted(terms, project):
    settled(terms, "The card over a term.", "hover card", "pop-up")
    path = transcripts(project) / f"{SESSION}.jsonl"
    path.write_text(said("user", "u1", "A pop-up") + said("assistant", "a1", ["A hover card"]))
    assert "(1 read), 2 places" in terms("index").stdout
    assert "(0 read), 2 places" in terms("index").stdout
    with path.open("a") as f:
        f.write(said("user", "u2", "Another pop-up") + '{"type": "user", "uuid": "u3", "message": {"content": "a pop-up still bei')
    assert "(1 read), 3 places" in terms("index").stdout  # the line still being written waits
    assert [h[:3] for h in index(project)["sessions"][SESSION]["hits"]] == [["u1", 1, "user"], ["a1", 1, "assistant"], ["u2", 2, "user"]]
    with path.open("a") as f:
        f.write('ng written"}}\n')
    assert "(1 read), 4 places" in terms("index").stdout
    assert index(project)["sessions"][SESSION]["hits"][-1][:2] == ["u3", 3]
    path.write_text(said("user", "u9", "A new start with a pop-up"))  # rewritten: read again from the top
    assert [h[0] for h in index(project)["sessions"][SESSION]["hits"]] != ["u9"]
    assert "(1 read), 1 places" in terms("index").stdout
    path.unlink()
    assert "conversations" not in terms("index").stdout
    assert index(project)["sessions"] == {}


def test_a_side_discussion_lists_only_its_own_messages_numbered_on_their_own_and_dated_by_them(terms, project):
    settled(terms, "The card over a term.", "hover card", "pop-up")
    main, side = "11111111-0000-0000-0000-000000000000", "22222222-0000-0000-0000-000000000000"
    fork = {"forkedFrom": {"sessionId": main, "messageUuid": "u1"}}
    (transcripts(project) / f"{main}.jsonl").write_text(
        json.dumps({"type": "queue-operation", "timestamp": "2026-12-01T10:00:01Z"}) + "\n"
        + said("user", "u1", "[M1] A hover card") + said("user", "u2", "[M2] A pop-up"))
    (transcripts(project) / f"{side}.jsonl").write_text(
        json.dumps({"type": "attachment", "timestamp": "2026-12-01T10:00:00Z", **fork}) + "\n"
        + said("user", "c1", "[M1] A hover card", **fork) + said("user", "c2", "[M2] A pop-up", **fork)
        + said("user", "s1", "[Side discussion S1] The user selected this passage to discuss:\n\n> A hover card\n> or a pop-up\n\n"
               "Is a hover card slow?", timestamp="2026-12-01T11:00:00Z")
        + said("assistant", "s2", ["No, a hover card waits 500 ms."])
        + said("user", "s3", "[S1.M2] And a pop-up?"))
    # A handoff starts a new session with the main conversation's gist, which is not the user's to count.
    handoff = "33333333-0000-0000-0000-000000000000"
    (transcripts(project) / f"{handoff}.jsonl").write_text(said(
        "user", "h1", "The gist: a hover card, a pop-up.\n\n---\n[Side discussion S2] The user selected this passage to discuss:"
        "\n\n> A pop-up\n\nWhy a hover card?", timestamp="2026-12-01T12:00:00Z"))
    assert terms("where", "1").stdout.splitlines() == [
        "T1 hover card (settled): 6 places in 3 conversations",
        "11111111 M1 (you): hover card: A hover card",
        "11111111 M2 (you): pop-up (retired): A pop-up",
        "22222222 S1.M1 (you): hover card: Is a hover card slow?",
        "22222222 S1.M1 (Claude): hover card: No, a hover card waits 500 ms.",
        "22222222 S1.M2 (you): pop-up (retired): And a pop-up?",
        "33333333 S2.M1 (you): hover card: Why a hover card?",
    ]


def test_the_transcript_index_starts_over_when_the_words_change(terms, project):
    settled(terms, "The card over a term.", "hover card", "pop-up")
    (transcripts(project) / f"{SESSION}.jsonl").write_text(said("user", "u1", "[M2] A pop-up, a tooltip"))
    assert "(1 read), 1 places" in terms("index").stdout
    terms("alias", "1", "-w", "tooltip")
    assert "(1 read), 2 places" in terms("index").stdout
    assert terms("where", "tooltip").stdout.splitlines()[-1] == "aaaa1111 M2 (you): tooltip (retired): A pop-up, a tooltip"


def load_terms():
    sys.path.insert(0, str(SCRIPTS))
    import terms_core
    return terms_core


def test_stems_are_the_ones_the_editors_terms_server_gives():
    # stems.json comes from @orama/stemmers, which the extension's server uses; its
    # tests check Orama against the same file.
    t = load_terms()
    cases = json.loads((SCRIPTS / "stems.json").read_text())
    for lang, stemmer in (("english", t.stem_english), ("russian", t.stem_russian)):
        wrong = {w: (s, stemmer(w)) for w, s in cases[lang].items() if stemmer(w) != s}
        assert not wrong, f"{lang}: {len(wrong)} differ, e.g. {list(wrong.items())[:5]}"
    assert [t.stem(w) for w in ("cards", "наборы", "ёлки", "café", "абв2", "x²", "日本")] == \
        ["card", "набор", "елк", "café", "абв2", "x²", "日本"]


def test_where_counts_inflections_by_stem_and_check_stays_exact(terms, project):
    settled(terms, "The card over a term.", "hover card", "pop-up")
    terms("propose", "A named set of features.", "-w", "feature", "set", "-w", "набор*", "фич*", "-r", "feature set")
    (project / "docs" / "a.md").write_text(
        "Hover cards and hover card.\n\nTwo pop-ups, `hover cards`.\n\nFeature sets, наборы фичей.\n")
    assert terms("where", "1").stdout.splitlines() == [
        "T1 hover card (settled): 3 places in 1 file",
        "docs/a.md:1: Hover cards (inflection of 'hover card')", "docs/a.md:1: hover card",
        "docs/a.md:3: pop-ups (inflection of retired 'pop-up')"]
    assert terms("where", "2").stdout.splitlines()[1:] == [
        "docs/a.md:5: Feature sets (inflection of 'feature set')", "docs/a.md:5: наборы фичей"]
    assert index(project)["files"]["docs/a.md"]["hits"][0] == [1, 0, "Hover cards", "hover card", "inflection"]
    assert terms("check", "-n", "docs/a.md").stdout == ""  # an inflection of a retired word is a hint, not a match


def test_where_names_what_it_cannot_answer(terms, project):
    settled(terms, "The card over a term.", "hover card")
    assert terms("where", "hover", "card").stdout == "T1 hover card (settled): none of its words appear in the project's Markdown, code comments or conversations\n"
    assert "'gadget' is not a word of any entry" in terms("where", "gadget").stderr
    terms("rm", "1")
    assert "T1 is dismissed" in terms("where", "1").stderr


def test_index_syncs_a_changed_glossary_and_keeps_the_conflicts_it_leaves(terms, project):
    n = settled(terms, "The card over a term.", "hover card", "pop-up")
    terms("index")
    assert index(project)["glossary"] == {}  # never synced: the first sync is the user's
    assert terms("glossary", "sync").returncode == 0
    path = project / "GLOSSARY.md"
    path.write_text(path.read_text().replace("The card over", "The card shown over"))
    result = terms("index")
    assert "terms.json: updated T1 hover card" in result.stdout
    assert index(project)["glossary"]["conflicts"] == []
    terms("edit", n, "Mine.")  # syncs the glossary at once
    path.write_text(path.read_text().replace("Mine.", "Theirs."))
    terms("edit", n, "Mine again.")
    result = terms("index")
    assert "conflict on 'hover card'" in result.stdout
    [c] = index(project)["glossary"]["conflicts"]
    assert c == {"term": "hover card", "why": "terms.json and GLOSSARY.md both changed it since the last sync",
                 "terms": "Mine again.; not: pop-up", "glossary": "Theirs.; not: pop-up", "line": 3,
                 "choices": [{"take": "terms", "does": "keep terms.json's version of 'hover card' and write it into GLOSSARY.md"},
                             {"take": "glossary", "does": "keep GLOSSARY.md's version of 'hover card' and write it into terms.json"}]}
    stamp = index(project)["glossary"]["stamp"]
    assert "conflict" not in terms("index").stdout  # nothing changed since
    terms("glossary", "sync", "--take", "glossary")
    terms("index")
    assert index(project)["glossary"]["conflicts"] == [] and index(project)["glossary"]["stamp"] != stamp


def test_the_index_keeps_a_retired_word_conflict_with_its_one_fix(terms, project):
    settled(terms, "The card over a term.", "hover card", "pop-up")
    terms("glossary", "sync")
    path = project / "GLOSSARY.md"
    path.write_text(path.read_text() + "\n## pop-up\n\nA card.\n")
    terms("index")
    [c] = index(project)["glossary"]["conflicts"]
    assert c["terms"] == "a retired word of 'hover card' (T1)" and c["line"] == 9
    assert c["choices"] == [{"take": "terms", "does": "remove 'pop-up' from GLOSSARY.md; 'hover card' (T1) stays the term"}]


# --- code ---------------------------------------------------------------------------

CODE = (
    "// A popUp and two hoverCards; the `popUp` in backticks is a mention.\n"
    "const popUp = \"a pop-up in a string\"; // a pop-up after code\n"
    "/* In a block:\n   POP_UP and a pop-up. */\n"
)


def comments(terms, *args, stdin=""):
    return [json.loads(line) for line in terms("comments", *args, stdin=stdin).stdout.splitlines()]


def test_comments_keeps_a_code_files_comments_at_their_places(terms, project):
    (project / "a.ts").write_text(CODE)
    (project / "b.py").write_text('import os  # the os module\ndef f():\n    """Docs here."""\n    return "# no"\n')
    (project / "README.md").write_text("# Read me\n")
    found = {f["path"]: f for f in comments(terms, "a.ts", "b.py", "README.md")}
    ts = found["a.ts"]["text"].split("\n")
    assert found["a.ts"]["language"] == "TypeScript" and len(ts) == len(CODE.split("\n"))
    assert ts[0] == "   A popUp and two hoverCards; the `popUp` in backticks is a mention."
    assert ts[1].strip() == "a pop-up after code" and ts[1].index("a pop-up") == CODE.split("\n")[1].rindex("a pop-up")
    assert ts[2].strip() == "In a block:" and ts[3].strip() == "POP_UP and a pop-up."
    assert [line.strip() for line in found["b.py"]["text"].split("\n")] == ["the os module", "", "Docs here.", "", ""]
    assert found["README.md"] == {"path": "README.md", "language": None, "text": None}
    unsaved = comments(terms, "--text", "-", "a.ts", stdin="let x = 1; // unsaved\n")
    assert unsaved[0]["text"] == " " * 14 + "unsaved\n"


def test_comments_serves_one_answer_a_line(terms, project):
    requests = [{"id": 1, "path": "x.go", "text": "x := 1 // go\n"}, {"id": 2, "path": "notes.md", "text": "# hi\n"},
                {"id": 3, "path": "untitled", "text": "# shell\n", "language": "bash"}]
    out = terms("comments", "--serve", stdin="".join(json.dumps(r) + "\n" for r in requests))
    answers = [json.loads(line) for line in out.stdout.splitlines()]
    assert answers == [{"id": 1, "language": "Go", "text": "          go\n"},
                       {"id": 2, "language": None, "text": None},
                       {"id": 3, "language": "Bash", "text": "  shell\n"}]


def test_a_name_several_lexers_claim_is_read_as_the_attribute_the_editor_or_pygments_says(terms, project):
    (project / "a.fs").write_text("module Demo\n// a pop-up\n")
    (project / "a.h").write_text("// a pop-up\n")
    guess = comments(terms, "a.fs")[0]
    assert (guess["language"], guess["undecided"], guess["pattern"]) == ("Forth", ["Forth", "F#"], "*.fs")
    editor = comments(terms, "--language", "fsharp", "a.fs")[0]
    assert (editor["language"], editor["text"].split("\n")[1].strip()) == ("F#", "a pop-up")
    assert editor["undecided"] == ["F#", "Forth"]  # the editor's answer is not saved: still asked
    assert "undecided" not in comments(terms, "a.h")[0]  # C and Objective-C read its comments alike
    assert terms("language", "*.fs", "fsharp").stdout == ".gitattributes: *.fs linguist-language=F#\n"
    settled = comments(terms, "--language", "forth", "a.fs")[0]
    assert settled["language"] == "F#" and "undecided" not in settled  # the attribute outranks the editor
    assert terms("language", "*.fs", "Forth").stdout == ".gitattributes: *.fs linguist-language=Forth\n"
    assert (project / ".gitattributes").read_text() == "*.fs linguist-language=Forth\n"
    assert "no lexer of code is named 'Klingon'" in terms("language", "*.fs", "Klingon").stderr


def test_the_index_says_which_names_it_guessed_and_reads_them_again_once_answered(terms, project):
    settled(terms, "The card over a term.", "hover card", "pop-up")
    (project / "a.fs").write_text("// a pop-up\n")
    (project / "b.fs").write_text("let x = 1 // a pop-up\n")
    out = terms("index").stdout.splitlines()
    assert out[1] == "guessed 2 *.fs files as Forth (Forth or F#?): terms language '*.fs' NAME saves the answer in .gitattributes"
    assert terms("where", "1").stdout.startswith("T1 hover card (settled): none")
    terms("language", "*.fs", "F#")
    assert terms("index").stdout == ".claude/hitm/index.json: 0 Markdown and 2 code files (2 read), 2 places of the words of 1 entries\n"


def test_names_split_as_the_editors_terms_server_splits_them():
    # names.json comes from the extension's server (src/core/codeNames.ts); its tests
    # check the server against the same file.
    t = load_terms()
    cases = json.loads((SCRIPTS / "names.json").read_text())
    wrong = {n: (want, got) for n, want in cases["parts"].items()
             if (got := [n[s:e] for s, e in t.name_parts(n)]) != want}
    assert not wrong
    assert {w: t.word_as_spoken(w) for w in cases["spoken"]} == cases["spoken"]


def test_where_and_check_read_code_comments_and_their_code_names(terms, project):
    settled(terms, "The card over a term.", "hover card", "pop-up")
    (project / "a.ts").write_text(CODE)
    assert terms("where", "1").stdout.splitlines() == [
        "T1 hover card (settled): 5 places in 1 file",
        "a.ts:1: hoverCards (inflection of 'hover card')", "a.ts:1: popUp (retired)",
        "a.ts:2: pop-up (retired)", "a.ts:4: POP_UP (retired)", "a.ts:4: pop-up (retired)"]
    assert [line.split(": ", 1)[1] for line in terms("check", "-n", "a.ts").stdout.splitlines()] == [
        "'popUp' -> 'hover card' (T1)", "'pop-up' -> 'hover card' (T1)",
        "'POP_UP' -> 'hover card' (T1)", "'pop-up' -> 'hover card' (T1)"]
    (project / "a.ts").write_text("// popUps, an inflection: a hint in the editor, not a match\n")
    assert terms("check", "-n", "a.ts").returncode == 0


def test_the_index_leaves_out_code_git_says_is_not_the_projects(terms, project):
    settled(terms, "The card over a term.", "hover card", "pop-up")
    paths = ("src/a.js", "vendor/lib.js", "node_modules/m/i.js", "gen/api.ts", "lib/copy.py", "kept/k.py")
    for path in paths:
        (project / path).parent.mkdir(parents=True, exist_ok=True)
        (project / path).write_text("// a pop-up\n" if path.endswith(("js", "ts")) else "# a pop-up\n")
    (project / "data.txt").write_text("a pop-up in plain text\n")
    (project / ".gitignore").write_text("node_modules/\n")
    (project / ".gitattributes").write_text(
        "gen/** linguist-generated\nlib/** linguist-vendored\nkept/** linguist-vendored=false\n")
    out = terms("index").stdout
    assert out.startswith(".claude/hitm/index.json: 0 Markdown and 3 code files")
    # No folder name is guessed at: vendor/ is the project's own unless git says otherwise.
    assert sorted(index(project)["files"]) == ["kept/k.py", "src/a.js", "vendor/lib.js"]


def test_a_mark_on_a_code_name_holds_on_a_line_that_also_has_code(terms, project):
    settled(terms, "The card over a term.", "hover card", "pop-up")
    (project / "a.ts").write_text("let y = 3; // a popUp here\n// a popUp there\n")
    result = terms("rm", "1", "@", "a.ts:1:17", "-w", "popUp")
    assert result.stdout == "T1 'popUp' at a.ts:1: not this idea here\n"
    assert shared(project)["entries"]["hover card"]["not_here"] == [{"path": "a.ts", "word": "popUp", "near": "a popUp here"}]
    assert terms("check", "-n", "a.ts").stdout == "a.ts:2: 'popUp' -> 'hover card' (T1)\n"
    assert terms("where", "1").stdout.splitlines()[1:] == ["a.ts:2: popUp (retired)"]
    assert "a.ts:1  'popUp'  (a popUp here)" in terms("1").stdout
    # Without -w, a place in a code name is marked by the whole name, as an editor marks it.
    assert terms("rm", "1", "@", "a.ts:2:6").stdout == "T1 'popUp' at a.ts:2: not this idea here\n"
    assert terms("reopen", "1", "@", "a.ts:1:17").stdout == "T1: 1 place in a.ts counted again\n"
    unsaved = "let y = 3; // a popUp here\n"
    result = terms("reopen", "1", "@", "a.ts:1:17", "--text", "-", stdin=unsaved)
    assert "not marked not this idea here at a.ts:1" in result.stderr


# --- not this idea here -------------------------------------------------------------

API = "# API\n\nThe build prints a warning when the cache is stale.\n\nA warning here, and a warning there.\n"


def test_not_this_idea_here_leaves_one_place_out_of_check_and_where_and_is_shared(terms, project):
    settled(terms, "A flagged finding.", "diagnostic", "warning")
    (project / "docs" / "api.md").write_text(API)
    result = terms("rm", "1", "@", "docs/api.md:3")
    assert result.stdout == "T1 'warning' at docs/api.md:3: not this idea here\n"
    assert shared(project)["entries"]["diagnostic"]["not_here"] == [
        {"path": "docs/api.md", "word": "warning", "near": "The build prints a warning when the cache is"}]
    check = terms("check", "-n", "docs/api.md")
    assert [line.split(":")[1] for line in check.stdout.splitlines()] == ["5", "5"]
    assert terms("where", "1").stdout.splitlines()[1:] == ["docs/api.md:5: warning (retired)"] * 2
    assert "not this idea here:\n  docs/api.md:3  'warning'" in terms("1").stdout
    assert shared(project)["entries"]["diagnostic"]["status"] == "settled"


def test_a_mark_follows_its_words_not_its_line_number(terms, project):
    settled(terms, "A flagged finding.", "diagnostic", "warning")
    path = project / "docs" / "api.md"
    path.write_text(API)
    terms("rm", "1", "@", "docs/api.md:3")
    path.write_text("# API\n\nAn intro.\n\n" + API.split("\n\n", 1)[1])
    assert terms("check", "-n", "docs/api.md").stdout.count("docs/api.md:7:") == 2
    assert "docs/api.md:5" not in terms("check", "-n", "docs/api.md").stdout
    assert "docs/api.md:5  'warning'" in terms("1").stdout
    path.write_text(API.replace("prints a warning", "prints a loud warning"))
    assert "docs/api.md:3:" in terms("check", "-n", "docs/api.md").stdout
    assert "docs/api.md  no longer found: the words around it changed" in terms("1").stdout


def test_a_mark_on_an_inflection_keeps_its_text(terms, project):
    settled(terms, "The card over a term.", "hover card", "pop-up")
    (project / "docs" / "a.md").write_text("Hover cards here.\n\nHover cards there.\n")
    result = terms("rm", "1", "@", "docs/a.md:3")
    assert result.stdout == "T1 'Hover cards' at docs/a.md:3: not this idea here\n"
    assert shared(project)["entries"]["hover card"]["not_here"] == [
        {"path": "docs/a.md", "word": "Hover cards", "near": "Hover cards there"}]
    assert terms("where", "1").stdout.splitlines()[1:] == ["docs/a.md:1: Hover cards (inflection of 'hover card')"]
    # As an editor marks a near match, by its text: the same mark.
    assert "already marked" in terms("rm", "1", "@", "docs/a.md:3", "-w", "Hover cards").stdout
    assert terms("reopen", "1", "@", "docs/a.md:3").stdout == "T1: 1 place in docs/a.md counted again\n"


def test_a_mark_reads_the_file_again_in_the_index(terms, project):
    settled(terms, "A flagged finding.", "diagnostic", "warning")
    (project / "docs" / "api.md").write_text(API)
    (project / "b.md").write_text("A warning.\n")
    terms("index")
    terms("rm", "1", "@", "docs/api.md:3")
    assert "(1 read), 3 places" in terms("index").stdout
    assert index(project)["files"]["docs/api.md"]["not_here"]
    terms("reopen", "1", "@", "docs/api.md:3")
    assert "(1 read), 4 places" in terms("index").stdout


def test_a_mark_can_be_made_from_unsaved_text_on_stdin(terms, project):
    settled(terms, "A flagged finding.", "diagnostic", "warning")
    path = project / "docs" / "api.md"
    path.write_text("# API\n")
    result = terms("rm", "1", "@", "docs/api.md:3", "--text", "-", stdin=API)
    assert result.stdout == "T1 'warning' at docs/api.md:3: not this idea here\n"
    assert shared(project)["entries"]["diagnostic"]["not_here"][0]["near"] == "The build prints a warning when the cache is"
    path.write_text(API)
    assert [line.split(":")[1] for line in terms("check", "-n", "docs/api.md").stdout.splitlines()] == ["5", "5"]


def test_a_line_with_several_words_needs_a_column(terms, project):
    settled(terms, "A flagged finding.", "diagnostic", "warning")
    (project / "docs" / "api.md").write_text(API)
    result = terms("rm", "1", "@", "docs/api.md:5")
    assert "docs/api.md:5 has 2 words of T1; pick one with docs/api.md:5:COL (COL 3 'warning', 23 'warning')" in result.stderr
    assert "not_here" not in shared(project)["entries"]["diagnostic"]
    assert terms("rm", "1", "@", "docs/api.md:5:25").stdout == "T1 'warning' at docs/api.md:5: not this idea here\n"
    assert terms("check", "-n", "docs/api.md").stdout.count("docs/api.md:5:") == 1
    assert "already marked" in terms("rm", "1", "@", "docs/api.md:5:23").stdout


def test_the_same_words_around_a_word_mark_each_place_they_appear(terms, project):
    settled(terms, "A flagged finding.", "diagnostic", "warning")
    (project / "a.md").write_text("It prints a warning.\n\nIt prints a warning.\n")
    result = terms("rm", "1", "@", "a.md:1")
    assert result.stdout == "T1 'warning' at a.md:1: not this idea here (and 1 more in a.md with the same words around it)\n"
    assert terms("check", "-n", "a.md").returncode == 0


def test_reopen_at_a_place_or_a_file_takes_marks_back(terms, project):
    settled(terms, "A flagged finding.", "diagnostic", "warning")
    path = project / "docs" / "api.md"
    path.write_text(API)
    terms("rm", "1", "@", "docs/api.md:3")
    terms("rm", "1", "@", "docs/api.md:5:3")
    assert terms("reopen", "1", "@", "docs/api.md:3").stdout == "T1: 1 place in docs/api.md counted again\n"
    hint = "; terms 1 lists its marks with the lines they cover now"
    assert f"not this idea here at docs/api.md:3{hint}" in terms("reopen", "1", "@", "docs/api.md:3").stderr
    assert f"no word of T1 at docs/api.md:4 (diagnostic, warning){hint}" in terms("reopen", "1", "@", "docs/api.md:4").stderr
    path.write_text("Rewritten.\n")  # the other mark no longer matches, and still goes with the file
    assert terms("reopen", "1", "@", "docs/api.md").stdout == "T1: 1 place in docs/api.md counted again\n"
    assert "not_here" not in shared(project)["entries"]["diagnostic"]
    assert terms("1").stdout.count("not this idea here") == 0


def test_reopen_reads_unsaved_text_on_stdin(terms, project):
    settled(terms, "A flagged finding.", "diagnostic", "warning")
    (project / "docs" / "api.md").write_text("# API\n")
    terms("rm", "1", "@", "docs/api.md:3", "--text", "-", stdin=API)
    assert "no word of T1 at docs/api.md:3" in terms("reopen", "1", "@", "docs/api.md:3").stderr
    result = terms("reopen", "1", "@", "docs/api.md:3", "--text", "-", stdin=API)
    assert result.stdout == "T1: 1 place in docs/api.md counted again\n"
    assert "not_here" not in shared(project)["entries"]["diagnostic"]


@pytest.mark.parametrize("args, message", [
    (["rm", "1", "@", "docs/api.md"], "takes one place: terms rm 1 @ docs/api.md:LINE"),
    (["rm", "1", "@", "docs/api.md:1"], "no word of T1 at docs/api.md:1 (diagnostic, warning)"),
    (["rm", "1", "@"], "rm 1 @ needs PATH:LINE"),
    (["reopen", "1", "@", "docs/api.md"], "T1 has no place marked not this idea here in docs/api.md"),
])
def test_marking_names_what_it_cannot_do(terms, project, args, message):
    settled(terms, "A flagged finding.", "diagnostic", "warning")
    (project / "docs" / "api.md").write_text(API)
    result = terms(*args)
    assert message in result.stderr and result.returncode == 1


def test_a_mark_is_kept_for_project_files_and_live_entries(terms, project, tmp_path):
    settled(terms, "A flagged finding.", "diagnostic", "warning")
    outside = tmp_path / "out.md"
    outside.write_text("A warning.\n")
    assert "is not in the project" in terms("rm", "1", "@", f"{outside}:1").stderr
    (project / "docs" / "api.md").write_text(API)
    terms("rm", "1")
    assert "T1 is dismissed" in terms("rm", "1", "@", "docs/api.md:3").stderr


def test_a_near_match_an_editor_hinted_can_be_marked_by_its_text(terms, project):
    settled(terms, "A small card over a word.", "hover card", "hover summary")
    path = project / "a.md"
    path.write_text("# A\n\nTwo hover summaries of the page.\n\nTwo hover summaries of the page.\n")
    result = terms("rm", "1", "@", "a.md:3:7", "-w", "hover", "summaries")
    assert result.stdout == ("T1 'hover summaries' at a.md:3: not this idea here "
                             "(and 1 more in a.md with the same words around it)\n")
    assert shared(project)["entries"]["hover card"]["not_here"] == [
        {"path": "a.md", "word": "hover summaries", "near": "Two hover summaries of the page"}]
    assert "a.md:3, a.md:5  'hover summaries'" in terms("1").stdout
    assert "already marked" in terms("rm", "1", "@", "a.md:5", "-w", "Hover  Summaries").stdout
    assert terms("reopen", "1", "@", "a.md:5").stdout == "T1: 1 place in a.md counted again\n"
    assert "not_here" not in shared(project)["entries"]["hover card"]


def test_a_near_match_mark_names_what_it_cannot_find(terms, project):
    settled(terms, "A small card over a word.", "hover card", "hover summary")
    (project / "a.md").write_text("Two hover summaries.\n")
    assert "no 'hover sumaries' at a.md:1" in terms("rm", "1", "@", "a.md:1", "-w", "hover", "sumaries").stderr
    assert "-w needs the text at that place" in terms("rm", "1", "@", "a.md:1", "-w").stderr
    # The entry's own word is marked as usual.
    (project / "a.md").write_text("One hover summary.\n")
    assert terms("rm", "1", "@", "a.md:1", "-w", "Hover", "summary").stdout == "T1 'hover summary' at a.md:1: not this idea here\n"
    assert shared(project)["entries"]["hover card"]["not_here"][0]["word"] == "hover summary"


def test_unalias_drops_the_marks_of_the_word(terms, project):
    settled(terms, "A flagged finding.", "diagnostic", "warning", "alert")
    (project / "docs" / "api.md").write_text(API)
    terms("rm", "1", "@", "docs/api.md:3")
    terms("unalias", "1", "-w", "warning")
    assert "not_here" not in shared(project)["entries"]["diagnostic"]


# --- rename -------------------------------------------------------------------------

def test_rename_makes_a_new_term_and_retires_the_old_one(terms, project):
    settled(terms, "The card over a term.", "hover card", "pop-up")
    result = terms("rename", "1", "info", "card")
    assert result.stdout == "T1 renamed: hover card is now info card (retired: hover card, pop-up)\n"
    entries = shared(project)["entries"]
    assert list(entries) == ["info card"]
    assert entries["info card"]["term"] == entries["info card"]["rec"] == "info card"
    assert entries["info card"]["words"] == ["hover card", "pop-up", "info card"]
    assert local(project)["ids"] == {"info card": 1}
    (project / "docs" / "a.md").write_text("A hover card shows.\n")
    assert "docs/a.md:1" in terms("check", "-n", "docs/a.md").stdout


def test_rename_can_take_a_retired_word_of_its_own_and_keeps_its_sightings(terms, project):
    settled(terms, "The card over a term.", "hover card", "pop-up")
    terms("rename", "1", "pop-up")
    entry = stored(project)[0]
    assert entry["term"] == "pop-up" and list(entry["words"]) == ["hover card", "pop-up"]
    assert entry["words"]["pop-up"][0]["where"] == "conversation"


def test_rename_writes_the_new_term_into_ideas_and_marks(terms, project):
    settled(terms, "The card over a term.", "hover card", "pop-up")
    settled(terms, "A list of Hover cards, or one HOVER CARD; `hover card` is code.", "card deck")
    (project / "docs" / "a.md").write_text("Our pop-up hover card is a window.\n")
    terms("rm", "1", "@", "docs/a.md:1:5")
    terms("rename", "1", "info", "card")
    entries = shared(project)["entries"]
    assert entries["card deck"]["idea"] == "A list of Info cards, or one INFO CARD; `hover card` is code."
    assert entries["info card"]["not_here"][0]["near"] == "Our pop-up info card is a"
    (project / "docs" / "a.md").write_text("Our pop-up info card is a window.\n")
    assert terms("check", "-n", "docs/a.md").returncode == 0  # the mark still holds once the file is renamed


def test_a_renamed_term_reaches_the_glossary_once_it_is_renamed_too(terms, project):
    settled(terms, "The card over a hover card.", "hover card", "pop-up")
    terms("glossary", "sync")
    path = project / "GLOSSARY.md"
    # The editor's rename rewrites the glossary's text; then terms rename runs.
    path.write_text(path.read_text().replace("a hover card", "an info card").replace("hover card", "info card"))
    result = terms("rename", "1", "info", "card")
    assert result.returncode == 0 and result.stderr == ""
    assert path.read_text() == (
        "# Glossary\n\n## info card\n\nThe card over an info card.\n\nNot: `hover card`, `pop-up`.\n")
    assert terms("glossary", "sync").stdout == "GLOSSARY.md and terms.json agree\n"


def test_a_glossary_not_yet_renamed_is_a_conflict_until_it_is(terms, project):
    settled(terms, "The card over a term.", "hover card", "pop-up")
    terms("glossary", "sync")
    path = project / "GLOSSARY.md"
    assert "conflict" in terms("rename", "1", "info", "card").stderr
    assert "## hover card" in path.read_text()
    path.write_text(path.read_text().replace("hover card", "info card"))
    assert terms("glossary", "sync").stdout == "GLOSSARY.md: updated info card\n"
    assert "Not: `hover card`, `pop-up`." in path.read_text()


@pytest.mark.parametrize("args, message", [
    (["rename", "1"], "rename needs an entry number and the new term"),
    (["rename", "2", "x"], "T2 is open: terms 2 TERM settles it"),
    (["rename", "1", "hover", "card"], "'hover card' is already the term of T1"),
    (["rename", "1", "lens"], "'lens' is a word of T2 (open)"),
])
def test_rename_names_what_it_cannot_do(terms, args, message):
    settled(terms, "The card over a term.", "hover card", "pop-up")
    terms("propose", "a way to look", "-w", "lens", "-w", "glass")
    assert message in terms(*args).stderr


@pytest.mark.parametrize("matched, term, new, out", [
    ("hover card", "hover card", "info card", "info card"),
    ("Hover cards", "hover card", "info card", "Info cards"),
    ("HOVER CARD", "hover card", "info card", "INFO CARD"),
    ("UI", "UI", "user interface", "user interface"),
    ("boxes", "box", "panel", "panels"),
    ("наборы фич", "набор фич", "feature view", "feature view"),
])
def test_renamed_word_carries_case_and_plural(matched, term, new, out):
    assert T.renamed_word(matched, term, new) == out


@pytest.mark.parametrize("word", ["info card", "hour log", "MCP server", "X server", "8-ball", "unused flag", "unimplemented stub", "update"])
def test_takes_an(word):
    assert T.takes_an(word)


@pytest.mark.parametrize("word", ["hover card", "user", "unit", "unique key", "utility", "one-off", "European", "URL", "UI", "1x"])
def test_takes_a(word):
    assert not T.takes_an(word)


@pytest.mark.parametrize("text, new, out", [
    ("A hover card and a hover card.", "info card", "An info card and an info card."),
    ("A HOVER CARD.", "info card", "AN INFO CARD."),
    ("Two hover cards, a new hover card.", "info card", "Two info cards, a new info card."),
    ("An hover card.", "user card", "A user card."),
    ("A hover card.", "help card", "A help card."),
])
def test_rename_in_writes_the_article_to_suit_the_new_term(text, new, out):
    assert T.rename_in(text, "hover card", new) == out


# uv and pip put a shell trampoline above a script whose interpreter path they will
# not write as a shebang: a string statement before the script's own lines, after
# which a `from __future__` import is refused. The launcher must run under it.
TRAMPOLINE = "#!/bin/sh\n'''exec' python3 \"$0\" \"$@\"\n' '''\n"


def test_the_launcher_runs_under_an_installer_s_shell_trampoline(tmp_path):
    body = (SCRIPTS / "terms").read_text().split("\n", 1)[1]
    script = tmp_path / "terms"
    script.write_text(TRAMPOLINE + body)
    env = {**os.environ, "PYTHONPATH": os.pathsep.join([str(SCRIPTS), str(SCRIPTS.parent.parent / "places" / "scripts")])}
    out = subprocess.run([sys.executable, str(script), "-h"], capture_output=True, text=True, env=env)
    assert out.returncode == 0, out.stderr
    assert out.stdout.startswith("terms:")
