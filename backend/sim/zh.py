"""Simplified Chinese text for the website.

The simulator keeps its English source text (events.json, traders.py, the LLM cache):
the LLM prompts and the saved answers depend on it. Everything written for the website
goes through zh(), which looks the English string up in data/zh.json. A string that is
not there is kept in English (missing() lists them, and a test checks the saved runs).
"""
from __future__ import annotations

import json
from functools import lru_cache

from .data import DATA_DIR


@lru_cache(maxsize=1)
def table() -> dict[str, str]:
    return json.loads((DATA_DIR / "zh.json").read_text())["strings"]


def zh(s):
    """The Chinese text for an English string (or the string itself if there is none)."""
    return table().get(s, s) if isinstance(s, str) else s
