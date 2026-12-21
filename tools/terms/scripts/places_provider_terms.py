"""The terms provider of the `places` index: where the words of the term list appear.

ADR 20261221-091336: a provider is a module the indexer imports, through a fixed
interface (places_core.py describes it). This one finds the words of every entry that
is not dismissed, inflections too, as `terms where` lists them: in Markdown read as
`terms check` reads prose, in code comments with code names read as their words, and
in conversations. Its key is the entries' words, and a file's key its not-here marks.
"""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.realpath(__file__)))

import terms_core

NAME = "terms"
VERSION = 1


class Reader:
    def __init__(self, root: str, state: dict) -> None:
        data = terms_core.load(root)
        # ADR 20261208-160149: glossary sync runs as this provider's step, before it reads,
        # so a sync that changes the list is read in the same run.
        kept = {"glossary": state.get("glossary") or {}}
        terms_core.index_glossary(root, data, kept)
        self.entries = terms_core.indexed(data)
        self.key = terms_core.words_key(self.entries)
        self.state = kept

    def file_key(self, path: str) -> str:
        return terms_core.marks_key(self.entries, path)

    def places(self, text: str, kind: str, path: str | None) -> list[list]:
        found = terms_core.find_words(self.entries, text, inflections=True, code=kind == "comment")
        if path is not None:
            found = terms_core.without_marked(found, text, path)
        return [[h.line, h.col, h.matched, h.word, *(["inflection"] if h.inflected else [])] for h in found]


def reader(root: str, state: dict) -> Reader:
    return Reader(root, state)
