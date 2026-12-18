"""Main simulation loop. Writes one JSON message per tick (the "tick message").

Run it from the backend folder:

    python -m sim.run --out ../frontend/public/runs/latest.json
"""
from __future__ import annotations

import argparse
import json
import math
from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np

from .data import Scenario, load_scenario
from .market import Market
from .spread import build_network, hear_step, herd_step
from .traders import SQUEEZE_JUMP, TRADER_TYPES, TYPE_KEYS

GENERIC_SAY = {1: ["Buying a bit", "Adding more"], -1: ["Selling", "Getting out"],
               0: ["Wait and see...", "Hmm..."]}
MOOD_BINS = np.linspace(-1, 1, 11)


@dataclass
class Config:
    n_traders: int = 10_000
    ticks_per_day: int = 10
    seed: int = 3
    n_display: int = 240        # cartoon people sent to the screen
    follows: int = 6            # people each trader follows
    impact: float = 0.03        # price move per tick for strong one-sided flow
    depth_frac: float = 0.01    # part of all trader size that equals one "depth"
    vol: float = 0.003          # random price noise per tick
    mood_decay: float = 0.03    # moods slowly calm down each tick
    value_adapt: float = 0.01   # each tick, beliefs about value move this much toward the price
    threshold: float = 0.3      # how strong a signal must be to trade
    say_chance: float = 0.35    # chance a cartoon says something when it hears news


class Simulation:
    def __init__(self, cfg: Config, scenario: Scenario):
        self.cfg, self.sc = cfg, scenario
        self.rng = rng = np.random.default_rng(cfg.seed)
        n = cfg.n_traders

        # Assign a type to each trader by share
        shares = np.array([t["share"] for t in TRADER_TYPES])
        counts = np.floor(shares / shares.sum() * n).astype(int)
        counts[0] += n - counts.sum()
        self.type_idx = np.repeat(np.arange(len(TRADER_TYPES)), counts)
        rng.shuffle(self.type_idx)
        self.p = {k: np.array([t[k] for t in TRADER_TYPES], dtype=float)[self.type_idx]
                  for k in ("size", "speed", "social", "herd", "w_mood", "w_value", "w_mom",
                            "activity", "noise", "lo", "hi")}
        self.is_short = self.type_idx == TYPE_KEYS.index("short")
        self.is_mm = self.type_idx == TYPE_KEYS.index("market_maker")

        self.follows, self.influence = build_network(n, cfg.follows, rng)

        # What each trader thinks the stock is really worth
        bias = np.array([t["value_bias"] for t in TRADER_TYPES])[self.type_idx]
        self.value = scenario.start_price * bias * np.exp(rng.normal(0, 0.06, n))

        # Trader state
        lo, hi = self.p["lo"], self.p["hi"]
        self.pos = np.round(lo + (hi - lo) * rng.uniform(0.3, 0.7, n))
        self.mood = np.zeros(n)
        self.heard = np.zeros(n, dtype=bool)
        self.stance = np.zeros(n, dtype=np.int8)

        depth = float(self.p["size"].sum() * cfg.depth_frac)
        self.market = Market(scenario.start_price, depth, cfg.impact, cfg.vol, rng)
        self.event_at = {ev.tick: j for j, ev in enumerate(scenario.events)}
        self.cur_event = -1
        self.event_tick = 0

        self.display = self._pick_display()

    def _pick_display(self) -> np.ndarray:
        """Pick the traders drawn as cartoons: every type shows up, big types show more."""
        out = []
        rest = self.cfg.n_display
        for i, t in reversed(list(enumerate(TRADER_TYPES))):
            ids = np.flatnonzero(self.type_idx == i)
            want = rest if i == 0 else max(6, round(t["share"] * self.cfg.n_display))
            want = min(want, len(ids))
            out.extend(self.rng.choice(ids, want, replace=False).tolist())
            rest -= want
        return np.array(sorted(out))

    # ---- one tick -------------------------------------------------------------
    def step(self, t: int) -> dict:
        cfg, rng, p, n = self.cfg, self.rng, self.p, self.cfg.n_traders
        news_now = t in self.event_at
        if news_now:
            self.cur_event = self.event_at[t]
            self.event_tick = t
            self.heard[:] = False

        # 1. News spreads. News from the night or weekend has had time to spread before the open.
        newly = hear_step(self.heard, self.follows, p["speed"], p["social"], rng)
        if news_now and self.sc.events[self.cur_event].before_open:
            for _ in range(cfg.ticks_per_day - 1):
                newly |= hear_step(self.heard | newly, self.follows, p["speed"], p["social"], rng)
        if self.cur_event == 0 and t == 0:
            newly[:] = True  # everyone knows the starting mood
        self.heard |= newly
        ev = self.sc.events[self.cur_event]
        if newly.any():
            sig = np.array([ev.signals.get(k, [0, 0]) for k in TYPE_KEYS])[self.type_idx]
            idx = np.flatnonzero(newly)
            self.mood[idx] = np.clip(0.4 * self.mood[idx] + sig[idx, 0]
                                     + rng.normal(0, 0.25, idx.size), -1, 1)
            self.value[idx] *= 1.0 + sig[idx, 1] * np.exp(rng.normal(0, 0.2, idx.size))

        # 2. Moods spread between friends, and slowly calm down
        self.mood = np.clip(herd_step(self.mood, self.follows, p["herd"]), -1, 1)
        self.mood *= 1.0 - cfg.mood_decay

        # 3. Each trader decides
        price = self.market.price
        self.value += cfg.value_adapt * (price - self.value)
        gap = np.clip(np.log(self.value / price), -0.7, 0.7)
        gap[self.is_mm] = math.log(self.market.ema(cfg.ticks_per_day * 3) / price)
        mom = self.market.momentum(cfg.ticks_per_day)
        z = (p["w_mood"] * self.mood + p["w_value"] * gap + p["w_mom"] * mom * 5
             + p["noise"] * rng.standard_normal(n))
        active = rng.random(n) < p["activity"]
        buy = active & (z > cfg.threshold) & (self.pos < p["hi"])
        sell = active & (z < -cfg.threshold) & (self.pos > p["lo"])
        # Short squeeze: short sellers must buy back when the price jumps fast
        if mom > SQUEEZE_JUMP:
            forced = self.is_short & (self.pos < 0) & (rng.random(n) < 0.5)
            buy |= forced
            sell &= ~forced
            z[forced] = 2.0
        qty = p["size"] * np.clip(np.abs(z), 0, 2)
        buy_vol, sell_vol = float(qty[buy].sum()), float(qty[sell].sum())
        self.pos[buy] += 1
        self.pos[sell] -= 1

        # 4. Market makes the new price
        drift = self.sc.drift_by_day[t // cfg.ticks_per_day] / cfg.ticks_per_day
        new_price = self.market.clear(buy_vol, sell_vol, drift)

        # 5. Which team each trader is on: what they wanted the last time they looked at
        # the market (even if they had no cash or shares left to act on it)
        want = np.where(z > cfg.threshold, 1, np.where(z < -cfg.threshold, -1, 0)).astype(np.int8)
        self.stance[active] = want[active]
        self.stance[buy], self.stance[sell] = 1, -1

        return self._message(t, new_price, buy_vol + sell_vol, newly, news_now, ev)

    # ---- output ---------------------------------------------------------------
    def _message(self, t, price, volume, newly, news_now, ev) -> dict:
        rng, d = self.rng, self.display
        agents = []
        for i in d:
            say = None
            k = TYPE_KEYS[self.type_idx[i]]
            if newly[i] and rng.random() < self.cfg.say_chance:
                quotes = ev.quotes.get(k)
                say = rng.choice(quotes) if quotes else rng.choice(GENERIC_SAY[int(self.stance[i])])
            agents.append([int(round(self.mood[i] * 100)), int(self.stance[i]),
                           int(self.heard[i]), None if say is None else str(say)])

        by_type, heard_by_type = {}, {}
        for i, k in enumerate(TYPE_KEYS):
            m = self.type_idx == i
            by_type[k] = [round(float((self.stance[m] < 0).mean()), 3),
                          round(float((self.stance[m] > 0).mean()), 3)]
            heard_by_type[k] = round(float(self.heard[m].mean()), 3)
        hist = np.histogram(self.mood, MOOD_BINS)[0] / self.cfg.n_traders
        short_units = -self.pos[self.pos < 0].sum()
        money = self.p["size"] / self.p["size"].sum()  # each trader's share of all buying power
        return {
            "kind": "tick", "t": t, "day": self.sc.days[t // self.cfg.ticks_per_day],
            "price": round(price, 2), "volume": round(volume, 1),
            "news": self.sc.events[self.cur_event].id, "news_now": news_now,
            "agents": agents,
            "stats": {
                "heard_pct": round(float(self.heard.mean()), 3),
                "heard_by_type": heard_by_type,
                "ticks_since_news": t - self.event_tick,
                "buyers": int((self.stance > 0).sum()), "sellers": int((self.stance < 0).sum()),
                "watchers": int((self.stance == 0).sum()),
                "sell_money": round(float(money[self.stance < 0].sum()), 3),
                "buy_money": round(float(money[self.stance > 0].sum()), 3),
                "by_type": by_type,
                "mood_hist": [round(float(x), 4) for x in hist],
                "mood_mean": round(float(self.mood.mean()), 3),
                "fear_greed": int(round(50 + 50 * float(self.mood.mean()))),
                "short_units": float(short_units),
            },
        }

    def header(self) -> dict:
        sc = self.sc
        return {
            "kind": "header", "version": 1, "ticker": sc.ticker,
            "config": asdict(self.cfg), "ticks_per_day": self.cfg.ticks_per_day,
            "n_ticks": len(sc.days) * self.cfg.ticks_per_day, "days": sc.days,
            "types": [{"key": t["key"], "name": t["name"], "share": t["share"]}
                      for t in TRADER_TYPES],
            "agents": [{"id": int(i), "type": TYPE_KEYS[self.type_idx[i]],
                        "influence": round(float(self.influence[i]), 2)} for i in self.display],
            "events": [{"id": e.id, "date": e.date, "title": e.title, "text": e.text,
                        "status": e.status, "tick": e.tick} for e in sc.events],
            "real_prices": sc.real_prices,
            "background": sc.background,
            "start_price": sc.start_price,
        }


def run(cfg: Config | None = None, scenario: Scenario | None = None,
        signals_source: str = "hand") -> list[dict]:
    cfg = cfg or Config()
    scenario = scenario or load_scenario(cfg.ticks_per_day)
    sim = Simulation(cfg, scenario)
    out = [sim.header()]
    out[0]["signals_source"] = signals_source
    for t in range(len(scenario.days) * cfg.ticks_per_day):
        out.append(sim.step(t))
    return out


def fit_report(messages: list[dict]) -> dict:
    """Compare the simulated price with the real price on days we know."""
    header, ticks = messages[0], messages[1:]
    rows = []
    for r in header["real_prices"]:
        sim_price = ticks[r["tick"]]["price"]
        rows.append({"date": r["date"], "real": r["price"], "sim": sim_price,
                     "gap_pct": round(100 * (sim_price / r["price"] - 1), 1)})
    mean_gap = sum(abs(r["gap_pct"]) for r in rows) / len(rows)
    return {"rows": rows, "mean_abs_gap_pct": round(mean_gap, 1)}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", default="../frontend/public/runs/latest.json")
    ap.add_argument("--seed", type=int, default=Config.seed)
    ap.add_argument("--traders", type=int, default=Config.n_traders)
    ap.add_argument("--llm", action="store_true",
                    help="let an LLM read the news (once, saved in data/llm_cache) "
                         "instead of the hand-typed numbers")
    ap.add_argument("--llm-model", default=None, help="Claude model for --llm")
    ap.add_argument("--llm-agents", type=int, default=0,
                    help="with --llm: ask a panel of this many agents per trader type about each "
                         "news item, alone, and average them (0: one request per news item)")
    ap.add_argument("--offline", action="store_true",
                    help="with --llm: only use saved LLM answers, never call the API")
    args = ap.parse_args()
    cfg = Config(seed=args.seed, n_traders=args.traders)
    scenario = load_scenario(cfg.ticks_per_day)
    source = "hand"
    if args.llm:
        from .news_reader import DEFAULT_MODEL, read_news  # needs: pip install -e "backend[llm]"
        model = args.llm_model or DEFAULT_MODEL
        read_news(scenario.events, model=model, offline=args.offline, agents=args.llm_agents)
        source = f"llm:{model}" + (f":panel{args.llm_agents}" if args.llm_agents else "")
    msgs = run(cfg, scenario, signals_source=source)
    path = Path(args.out)
    path.parent.mkdir(parents=True, exist_ok=True)
    # A JSON array with one message per line: valid JSON, and still easy to read line by line
    with path.open("w") as f:
        f.write("[\n" + ",\n".join(json.dumps(m, separators=(",", ":")) for m in msgs) + "\n]\n")
    rep = fit_report(msgs)
    print(f"Wrote {len(msgs) - 1} ticks to {path}")
    for r in rep["rows"]:
        print(f"  {r['date']}  real ${r['real']:>7.2f}  sim ${r['sim']:>7.2f}  gap {r['gap_pct']:+.1f}%")
    print(f"Average gap: {rep['mean_abs_gap_pct']}%")


if __name__ == "__main__":
    main()
