import json

import numpy as np
import pytest

from sim.data import load_scenario, trading_days
from sim.run import Config, fit_report, run
from sim.spread import hear_step


@pytest.fixture(scope="module")
def messages():
    return run(Config(n_traders=3000, seed=3))


def test_trading_days_skip_weekends_and_holidays():
    days = trading_days("2026-11-20", "2026-11-30", ["2026-11-26"])
    assert days == ["2026-11-20", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-27",
                    "2026-11-30"]


def test_weekend_news_reaches_market_on_monday():
    sc = load_scenario(10)
    ev = next(e for e in sc.events if e.id == "affair_admitted")  # a Sunday
    assert sc.days[ev.tick // 10] == "2026-11-09"


def test_same_seed_gives_same_run():
    a = run(Config(n_traders=1000, seed=3))
    b = run(Config(n_traders=1000, seed=3))
    assert [m["price"] for m in a[1:]] == [m["price"] for m in b[1:]]


def test_messages_have_the_agreed_shape(messages):
    header, ticks = messages[0], messages[1:]
    assert header["kind"] == "header"
    assert len(ticks) == header["n_ticks"]
    n_agents = len(header["agents"])
    for m in ticks[:5]:
        assert m["kind"] == "tick"
        assert len(m["agents"]) == n_agents
        mood, stance, heard, say = m["agents"][0]
        assert -100 <= mood <= 100 and stance in (-1, 0, 1) and heard in (0, 1)
        s = m["stats"]
        assert s["buyers"] + s["sellers"] + s["watchers"] == 3000
        assert abs(sum(s["mood_hist"]) - 1) < 0.01
    json.dumps(messages)  # all of it can be sent as JSON


def test_every_trader_type_is_shown(messages):
    types = {a["type"] for a in messages[0]["agents"]}
    assert types == {t["key"] for t in messages[0]["types"]}


def _close(messages, day):
    return [m for m in messages[1:] if m["day"] == day][-1]["price"]


def test_big_moves_go_the_right_way(messages):
    # SEC report day: big fall. Huang returns: big jump (real: +31.5%, the model is
    # still too small here, see docs/PLAN.md Phase 7).
    assert _close(messages, "2026-11-20") < _close(messages, "2026-11-19")
    assert _close(messages, "2026-11-23") > _close(messages, "2026-11-20") * 1.08
    # Over the whole incident the stock falls a lot
    assert _close(messages, "2026-12-15") < 0.75 * 239


def test_retail_buys_the_dip_on_resignation(messages):
    day = [m for m in messages[1:] if m["day"] == "2026-11-12"][-1]
    sell, buy = day["stats"]["by_type"]["retail_us"]
    assert buy > sell


def test_price_stays_near_real_price():
    rep = fit_report(run(Config(seed=3)))
    assert rep["mean_abs_gap_pct"] < 15


def test_news_spreads_faster_with_friends_who_heard():
    rng = np.random.default_rng(0)
    n = 2000
    follows = rng.integers(0, n, (n, 5))
    speed, social = np.full(n, 0.01), np.full(n, 0.8)
    none_heard = hear_step(np.zeros(n, bool), follows, speed, social, rng).mean()
    half = np.zeros(n, bool)
    half[: n // 2] = True
    with_friends = hear_step(half, follows, speed, social, rng)[n // 2:].mean()
    assert with_friends > none_heard * 5
