"""Small grid search: find settings where the simulated price stays near the real one.

    python -m sim.tune
"""
from __future__ import annotations

import itertools
from dataclasses import replace

from .data import load_scenario
from .run import Config, fit_report, run

GRID = {
    "impact": [0.012, 0.02, 0.03],
    "depth_frac": [0.01, 0.02, 0.04],
    "value_adapt": [0.005, 0.01, 0.02],
    "mood_decay": [0.012, 0.03],
}


def score(cfg: Config, seeds=(1, 2, 3)) -> float:
    sc = load_scenario(cfg.ticks_per_day)
    gaps = [fit_report(run(replace(cfg, seed=s), sc))["mean_abs_gap_pct"] for s in seeds]
    return sum(gaps) / len(gaps)


def main() -> None:
    base = Config(n_traders=4000)
    results = []
    keys = list(GRID)
    for values in itertools.product(*GRID.values()):
        cfg = replace(base, **dict(zip(keys, values)))
        results.append((score(cfg), dict(zip(keys, values))))
    results.sort(key=lambda r: r[0])
    for s, params in results[:8]:
        print(f"{s:5.1f}%  {params}")


if __name__ == "__main__":
    main()
