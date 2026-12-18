"""Tune the model so the simulated price follows the real one (Phase 7).

    python -m sim.tune              # tune the model settings (hand-typed news), ~10 minutes
    python -m sim.tune --llm        # fit only the 2 LLM calibration numbers (calibrate.py)

Score = the average gap to the real closing prices, averaged over many random seeds,
plus a small penalty when the two biggest days (Nov 20: -14%, Nov 23: +31.5%) are too
small. Averaging over seeds matters: one lucky seed can look much better than the model is.

The search is simple: random settings first, then small random steps around the best
one. At the end the best settings are checked on 30 *other* seeds that the search never
saw, so the number we report is fair.
"""
from __future__ import annotations

import argparse
import random
from concurrent.futures import ProcessPoolExecutor
from dataclasses import replace

import numpy as np

from .data import load_scenario
from .run import Config, mean_gap, prices_only, scenario_for

SPACE = {
    "impact": (0.005, 0.05), "depth_frac": (0.003, 0.04), "mood_decay": (0.01, 0.06),
    "value_adapt": (0.003, 0.03), "threshold": (0.1, 0.45), "drift_to_value": (0.0, 1.5),
    "open_gap": (1.0, 12.0), "drift_scale": (0.6, 1.8), "mm_strength": (0.1, 1.5),
    "value_scale": (0.5, 2.5), "mood_scale": (0.5, 1.6),
}
LOG_SCALE = {"impact", "depth_frac", "mood_decay", "value_adapt"}
BIG_DAYS = [("2026-11-19", "2026-11-20", -14.0), ("2026-11-20", "2026-11-23", 31.5)]


def objective(prices: list[float], scenario, until: str | None = None) -> float:
    rows = [r for r in scenario.real_prices if until is None or r["date"] <= until]
    gap = 100 * float(np.mean([abs(prices[r["tick"]] / r["price"] - 1) for r in rows]))
    if until is not None:
        return gap
    tick = {r["date"]: r["tick"] for r in scenario.real_prices}
    miss = sum(abs(100 * (prices[tick[b]] / prices[tick[a]] - 1) - real) for a, b, real in BIG_DAYS)
    return gap + 0.1 * miss


def _score_one(args):
    cfg, scenario, until = args
    return objective(prices_only(cfg, scenario), scenario, until)


def score(pool, cfg: Config, scenario, seeds, until=None) -> float:
    return float(np.mean(list(pool.map(_score_one, [(replace(cfg, seed=s), scenario, until) for s in seeds]))))


def holdout(pool, cfg: Config, scenario, seeds=range(100, 130)) -> list[float]:
    cfgs = [replace(cfg, seed=s) for s in seeds]
    return [mean_gap(p, scenario) for p in pool.map(prices_only, cfgs, [scenario] * len(cfgs))]


def tune_model(pool, rounds: int, seed: int) -> None:
    rnd = random.Random(seed)
    scenario = load_scenario(Config.ticks_per_day)
    base = Config()
    seeds = range(1, 9)

    def sample(center=None, width=1.0):
        out = {}
        for k, (lo, hi) in SPACE.items():
            if center is None:
                x = lo * (hi / lo) ** rnd.random() if k in LOG_SCALE else rnd.uniform(lo, hi)
            elif k in LOG_SCALE:
                x = center[k] * np.exp(rnd.gauss(0, 0.25 * width))
            else:
                x = center[k] + rnd.gauss(0, 0.08 * width) * (hi - lo)
            out[k] = round(float(min(hi, max(lo, x))), 4)
        return out

    best = ({k: getattr(base, k) for k in SPACE}, score(pool, base, scenario, seeds))
    print(f"current settings: score {best[1]:.2f}")
    for i in range(rounds):
        p = sample() if i < rounds // 3 else sample(best[0], 1.0 if i < 2 * rounds // 3 else 0.5)
        s = score(pool, replace(base, **p), scenario, seeds)
        if s < best[1]:
            best = (p, s)
            print(f"round {i}: score {s:.2f}  {p}", flush=True)
    gaps = holdout(pool, replace(base, **best[0]), scenario)
    print(f"\nBest settings, checked on 30 new seeds: average gap {np.mean(gaps):.1f}% "
          f"(from {min(gaps):.1f}% to {max(gaps):.1f}%)")
    print("Put these into Config in sim/run.py:")
    for k, v in best[0].items():
        print(f"    {k} = {v}")


LLM_FIT_UNTIL = "2026-11-20"


def tune_llm(pool) -> None:
    """Fit the LLM mood and value scales on the news up to Nov 20; test on the later news."""
    from . import calibrate

    cfg = Config()
    print(f"Fitting on real prices up to {LLM_FIT_UNTIL} only. The later days "
          "(Huang returns, December) are the test.")
    results = []
    for ms in (0.5, 0.75, 1.0, 1.25, 1.5):
        for vs in (1.0, 1.5, 2.0, 2.5, 3.0):
            calibrate.LLM_MOOD_SCALE, calibrate.LLM_VALUE_SCALE = ms, vs
            scenario, _ = scenario_for("llm", cfg, offline=True, log=lambda *_: None)
            fit = score(pool, cfg, scenario, range(1, 9), until=LLM_FIT_UNTIL)
            results.append((fit, ms, vs, scenario))
    results.sort(key=lambda r: r[0])
    for fit, ms, vs, scenario in results[:5]:
        cfgs = [replace(cfg, seed=s) for s in range(100, 130)]
        runs = list(pool.map(prices_only, cfgs, [scenario] * len(cfgs)))
        test = [r for r in scenario.real_prices if r["date"] > LLM_FIT_UNTIL]
        test_gap = np.mean([100 * abs(p[r["tick"]] / r["price"] - 1) for p in runs for r in test])
        print(f"mood x {ms}, value x {vs}: fit gap {fit:.1f}%  |  on 30 new seeds: "
              f"test-days gap {test_gap:.1f}%, whole-run gap {np.mean([mean_gap(p, scenario) for p in runs]):.1f}%")
    print(f"\nBest fit: mood x {results[0][1]}, value x {results[0][2]}. "
          "Put these into LLM_MOOD_SCALE and LLM_VALUE_SCALE in sim/calibrate.py.")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--llm", action="store_true", help="fit only the LLM calibration numbers")
    ap.add_argument("--rounds", type=int, default=240)
    ap.add_argument("--seed", type=int, default=0)
    args = ap.parse_args()
    with ProcessPoolExecutor() as pool:
        tune_llm(pool) if args.llm else tune_model(pool, args.rounds, args.seed)


if __name__ == "__main__":
    main()
