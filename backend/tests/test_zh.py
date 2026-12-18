"""The website is in Simplified Chinese: every text the simulator writes has a translation."""
import json
import re
from pathlib import Path

import pytest

from sim import zh as zh_mod
from sim.data import DATA_DIR, load_scenario
from sim.run import GENERIC_SAY, Config, fact_checks, run
from sim.traders import TRADER_TYPES

RUNS = Path(__file__).resolve().parents[2] / "frontend" / "public" / "runs"
# Names and short forms that stay in Latin letters in the Chinese text
KEEP = re.compile(r"NVDA|SEC|CEO|ARK|AI")
LATIN = re.compile(r"[A-Za-z]{3,}")


def english_left(s: str) -> bool:
    return bool(LATIN.search(KEEP.sub("", s)))


def test_every_source_text_has_a_translation():
    table = zh_mod.table()
    raw = json.loads((DATA_DIR / "events.json").read_text())
    texts = [t["name"] for t in TRADER_TYPES]
    texts += [s for v in GENERIC_SAY.values() for s in v]
    texts += [p["why"] for p in raw["background"]["periods"]]
    for e in raw["events"]:
        texts += [e["title"], e["text"]] + [q for qs in e["quotes"].values() for q in qs]
    for r in json.loads((DATA_DIR / "whatif.json").read_text())["runs"]:
        texts += [r["title"], r["about"]]
    missing = [s for s in texts if s not in table]
    assert not missing, missing


def test_run_output_is_chinese():
    msgs = run(Config(n_traders=2000), load_scenario(10))
    h = msgs[0]
    for s in [t["name"] for t in h["types"]] + [e["title"] for e in h["events"]] + [e["text"] for e in h["events"]]:
        assert not english_left(s), s
    said = [a[3] for m in msgs[1:] for a in m["agents"] if a[3]]
    assert said and not [s for s in said if english_left(s)]
    for c in fact_checks(msgs):
        assert not english_left(c["check"] + c["real"] + c["sim"]), c


@pytest.mark.parametrize("path", sorted(RUNS.glob("*.json")), ids=lambda p: p.name)
def test_saved_runs_are_chinese(path):
    msgs = json.loads(path.read_text())
    if path.name == "index.json":
        left = [r["title"] + r["about"] for r in msgs if english_left(r["title"] + r["about"])]
    else:
        h = msgs[0]
        texts = [t["name"] for t in h["types"]] + [e["title"] + e["text"] for e in h["events"]]
        texts += [c["check"] + c["real"] + c["sim"] for c in h.get("checks") or []]
        texts += [h["whatif"]["title"] + h["whatif"]["about"]] if h.get("whatif") else []
        texts += [a[3] for m in msgs[1:] for a in m["agents"] if a[3]]
        left = [s for s in texts if english_left(s)]
    assert not left, left[:5]
