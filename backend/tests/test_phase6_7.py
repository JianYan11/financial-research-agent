"""Tests for the tuning tools, LLM calibration, what-if runs and live mode."""
import json

import pytest

from sim.calibrate import calibrate
from sim.data import Event, load_scenario
from sim.run import (Config, Simulation, fact_checks, mean_gap, prices_only, run,
                     scenario_for, seed_range, typical_seed)
from sim.whatif import apply


def test_quiet_run_gives_the_same_prices_as_a_full_run():
    cfg = Config(n_traders=1000, seed=5)
    sc = load_scenario(cfg.ticks_per_day)
    full = [m["price"] for m in run(cfg, sc)[1:]]
    fast = prices_only(cfg, sc)
    assert [round(p, 2) for p in fast] == full


def test_run_does_not_change_the_scenario_it_was_given():
    sc = load_scenario(10)
    before = [e.id for e in sc.events]
    run(Config(n_traders=500), sc)
    assert [e.id for e in sc.events] == before


def test_seed_range_and_typical_seed():
    cfg = Config(n_traders=800)
    sc = load_scenario(cfg.ticks_per_day)
    band = seed_range(cfg, sc, range(1, 6))
    assert len(band["gaps"]) == 5 and len(band["p50"]) == len(sc.days)
    assert all(lo <= mid <= hi for lo, mid, hi in zip(band["p10"], band["p50"], band["p90"]))
    seed = typical_seed(band)
    sorted_gaps = sorted(band["gaps"])
    assert band["gaps"][band["seeds"].index(seed)] == sorted_gaps[len(sorted_gaps) // 2]


def test_model_follows_the_real_price_over_many_seeds():
    """Phase 7 target: average gap under 10%, over seeds, not only for one lucky seed."""
    cfg = Config(n_traders=4000)
    sc = load_scenario(cfg.ticks_per_day)
    gaps = [mean_gap(prices_only(Config(n_traders=4000, seed=s), sc), sc) for s in range(11, 17)]
    assert sum(gaps) / len(gaps) < 10


def test_fact_checks_pass_for_the_main_run():
    checks = fact_checks(run(Config(n_traders=4000, seed=3)))
    assert len(checks) >= 7
    failed = [c["check"] for c in checks if not c["ok"]]
    assert not failed, failed


def test_llm_calibration_fixes_short_seller_direction():
    ev = Event(id="x", date="2026-11-06", title="t", text="", status="reported", signals={
        "short": [0.6, -0.08], "options": [-0.2, -0.02], "hedge_fund": [-0.5, -0.07],
        "active_fund": [-0.3, -0.04], "crypto_24h": [-0.4, -0.03]})
    (out,), notes = calibrate([ev], mood_scale=2.0, value_scale=2.0)
    assert out.signals["short"] == [-1.0, -0.16]     # direction fixed, then scaled (and clipped)
    assert out.signals["options"] == [-0.4, -0.04]
    assert ev.signals["short"] == [0.6, -0.08]       # the input is not changed
    assert any("short" in n for n in notes)


def test_llm_run_works_offline_from_saved_answers():
    cfg = Config(n_traders=1000)
    sc, label = scenario_for("llm", cfg, offline=True, log=lambda *_: None)
    assert label.startswith("llm:")
    assert all(e.signals for e in sc.events)


def test_whatif_remove_and_change():
    sc = apply(load_scenario(10), {"remove": ["returns"],
                                   "change": {"resigns": {"retail_us": [-0.6, -0.07]}}})
    ids = [e.id for e in sc.events]
    assert "returns" not in ids
    assert next(e for e in sc.events if e.id == "resigns").signals["retail_us"] == [-0.6, -0.07]


def test_whatif_without_return_ends_lower():
    cfg = Config(n_traders=3000, seed=3)
    real = prices_only(cfg, load_scenario(10))
    never = prices_only(cfg, apply(load_scenario(10), {"remove": ["returns"]}))
    assert never[-1] < real[-1]


def test_injected_good_news_lifts_the_price():
    cfg = Config(n_traders=3000, seed=4)

    def final(inject: bool) -> float:
        sim = Simulation(cfg, load_scenario(10))
        sim.quiet = True
        p = 0.0
        for t in range(260):
            if inject and t == 200:
                ev = Event(id="good", date="", title="Huge order", text="", status="what if",
                           signals={k: [0.8, 0.15] for k in ("retail_us", "options", "hedge_fund",
                                                             "active_fund", "crypto_24h", "short")})
                sim.inject(ev, t)
            p = sim.step(t)["price"]
        return p

    assert final(True) > final(False) * 1.03


def test_live_server_streams_ticks_and_accepts_news():
    pytest.importorskip("fastapi")
    from fastapi.testclient import TestClient

    from api.server import app

    with TestClient(app).websocket_connect("/ws") as ws:
        ws.send_text(json.dumps({"cmd": "start", "seed": 1, "traders": 600, "speed": 200}))
        header = json.loads(ws.receive_text())
        assert header["kind"] == "header" and header["live"] is True
        first = json.loads(ws.receive_text())
        assert first["kind"] == "tick" and first["t"] == 0
        ws.send_text(json.dumps({"cmd": "inject", "title": "Big news", "retail": 0.8,
                                 "pros": 0.5, "value": 0.1}))
        kinds = set()
        for _ in range(40):
            m = json.loads(ws.receive_text())
            kinds.add(m["kind"])
            if m["kind"] == "event":
                assert m["title"] == "Big news" and m["status"] == "what if"
                break
        assert "event" in kinds
