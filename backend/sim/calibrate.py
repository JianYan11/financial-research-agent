"""Calibrate the LLM's news numbers before the simulation uses them.

The LLM news reader (news_reader.py) gives, for each news item and trader type, a mood
(-1 = expects a fall, +1 = expects a rise) and a value change. Two problems were found
in the saved answers (data/llm_cache/):

1. **Short sellers' sign mix-up.** For short sellers the LLM often gave how *happy* they
   are instead of which way they expect the price to go. Bad news makes short sellers
   happy, so it wrote mood +0.6 for bad news (and -0.7 when Huang came back). The
   simulation needs the direction. Fix: when all the other professional traders
   (options, hedge funds, active funds, crypto) agree on the direction of a news item,
   short sellers follow that direction, keeping the LLM's strength. When the pros do
   not agree, the LLM's answer is kept.
2. **Numbers that are too small.** The LLM stays careful: its value changes are about
   2 to 3 times smaller than the hand-typed ones, and its moods are a bit too strong.
   Fix: one mood scale and one value scale, the same for every news item and every
   trader type. They are fitted only on the real prices up to Nov 20, so the later days
   (Huang returns, December) are a fair test of the LLM.

So the LLM still decides which news is bad or good, for whom, and how much more one news
item matters than another. Only two numbers are fitted.
"""
from __future__ import annotations

import copy

import numpy as np

from .data import Event

PROS = ("options", "hedge_fund", "active_fund", "crypto_24h")

# Fitted with `python -m sim.tune --llm` on the real prices up to Nov 20 only.
# Test on the later days (Nov 23 to Dec 15), 30 new seeds: see README.
LLM_MOOD_SCALE = 0.5
LLM_VALUE_SCALE = 2.5


def fix_short_direction(events: list[Event]) -> list[str]:
    """Make short sellers' mood and value point the same way as the other pros. Returns notes."""
    notes = []
    for ev in events:
        s = ev.signals.get("short")
        if not s:
            continue
        signs = {float(np.sign(ev.signals[k][0])) for k in PROS if k in ev.signals}
        if len(signs) != 1 or 0.0 in signs:
            continue  # the other pros do not all agree, so keep the LLM's answer
        direction = signs.pop()
        new = [round(direction * abs(s[0]), 3), round(direction * abs(s[1]), 3)]
        if new != list(s):
            notes.append(f"{ev.id}: short sellers {list(s)} -> {new}")
            ev.signals["short"] = new
    return notes


def calibrate(events: list[Event], mood_scale: float | None = None,
              value_scale: float | None = None) -> tuple[list[Event], list[str]]:
    """Return a calibrated copy of the events (the input is not changed) and notes."""
    mood_scale = LLM_MOOD_SCALE if mood_scale is None else mood_scale
    value_scale = LLM_VALUE_SCALE if value_scale is None else value_scale
    out = copy.deepcopy(events)
    notes = fix_short_direction(out)
    for ev in out:
        ev.signals = {k: [round(float(np.clip(m * mood_scale, -1, 1)), 3),
                          round(float(np.clip(v * value_scale, -0.5, 0.5)), 3)]
                      for k, (m, v) in ev.signals.items()}
    notes.append(f"all news: mood x {mood_scale:g}, value x {value_scale:g}")
    return out, notes
