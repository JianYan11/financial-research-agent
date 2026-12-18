"""Tests for the LLM news reader. They never call the real API."""
import json
from types import SimpleNamespace

import pytest

from sim import news_reader as nr
from sim.data import load_scenario
from sim.traders import TYPE_KEYS


def test_hide_numbers_removes_prices_and_moves():
    out = nr.hide_numbers("The stock closes at $178.67, down 4%, after -2.9% the day before.")
    assert "$" not in out and "%" not in out.replace("[a %]", "")
    assert "178" not in out and "2.9" not in out


def test_prompt_has_no_dates_and_only_earlier_news():
    events = load_scenario(10).events
    p = nr.build_prompt(events, 2)
    assert "2026" not in p
    assert events[1].title in p and events[2].title in p
    assert events[3].title not in p  # no news from the future


class FakeClient:
    def __init__(self):
        self.calls = 0
        self.messages = self

    def parse(self, **kw):
        self.calls += 1
        sig = [nr.TypeSignal(type=k, mood=-2.0, value=-0.05, quotes=["Oh no", " "]) for k in TYPE_KEYS]
        return SimpleNamespace(stop_reason="end_turn", parsed_output=nr.NewsReading(signals=sig),
                               usage=SimpleNamespace(input_tokens=500, output_tokens=300))


def test_read_news_calls_once_then_uses_saved_answers(tmp_path, monkeypatch):
    fake = FakeClient()
    monkeypatch.setitem(__import__("sys").modules, "anthropic",
                        SimpleNamespace(Anthropic=lambda: fake))
    events = load_scenario(10).events
    nr.read_news(events, cache_dir=tmp_path, log=lambda *_: None)
    assert fake.calls == len(events)
    assert events[0].signals["retail_us"] == [-1.0, -0.05]  # mood is clipped to -1..1
    assert events[0].quotes["retail_us"] == ["Oh no"]
    saved = list(tmp_path.glob("*.json"))
    assert len(saved) == len(events)
    assert "2026" not in json.loads(saved[0].read_text())["prompt"]

    again = load_scenario(10).events
    nr.read_news(again, cache_dir=tmp_path, offline=True, log=lambda *_: None)
    assert fake.calls == len(events)  # no new calls
    assert again[3].signals == events[3].signals


def test_offline_without_saved_answers_fails(tmp_path):
    with pytest.raises(RuntimeError):
        nr.read_news(load_scenario(10).events, cache_dir=tmp_path, offline=True, log=lambda *_: None)


class FakeAgentClient:
    """Answers as one agent: mood -0.2 for the first person of a type, -0.6 for the others."""

    def __init__(self):
        self.calls = 0
        self.messages = self

    def parse(self, **kw):
        self.calls += 1
        first = "Person 1:" in kw["messages"][0]["content"]
        a = nr.AgentReading(mood=-0.2 if first else -0.6, value=-0.1, quote="Sell!" if first else "Hold")
        return SimpleNamespace(stop_reason="end_turn", parsed_output=a,
                               usage=SimpleNamespace(input_tokens=400, output_tokens=60))


def test_personas_of_a_type_are_all_different():
    for k in TYPE_KEYS:
        people = [nr.persona(k, i).split(": ", 1)[1] for i in range(108)]
        assert len(set(people)) == 108


def test_panel_asks_each_agent_alone_and_averages(tmp_path, monkeypatch):
    fake = FakeAgentClient()
    monkeypatch.setitem(__import__("sys").modules, "anthropic",
                        SimpleNamespace(Anthropic=lambda **_: fake))
    events = load_scenario(10).events
    nr.read_news(events, cache_dir=tmp_path, agents=3, log=lambda *_: None)
    asked = [k for k in TYPE_KEYS if k not in nr.FIXED_TYPES]
    assert fake.calls == len(events) * len(asked) * 3
    assert events[0].signals["short"] == [round((-0.2 - 0.6 - 0.6) / 3, 3), -0.1]
    assert events[0].signals["index_fund"] == [0.0, 0.0]
    assert events[0].quotes["short"] == ["Sell!", "Hold"]
    assert len(list(tmp_path.glob("*panel3*.json"))) == len(events)
    p = nr.build_agent_prompt(events, 2, "short", 0)
    assert "2026" not in p and events[3].title not in p

    again = load_scenario(10).events
    nr.read_news(again, cache_dir=tmp_path, agents=3, offline=True, log=lambda *_: None)
    assert fake.calls == len(events) * len(asked) * 3  # no new calls
    assert again[4].signals == events[4].signals
