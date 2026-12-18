"""Turn buy and sell orders into a price.

This first version uses a simple "price impact" market: more buying than selling
moves the price up, more selling moves it down. It is a standard choice in
agent-based market models (for example Lux-Marchesi). A full order book can
replace it later without changing the rest of the code.
"""
from __future__ import annotations

import math

import numpy as np


class Market:
    def __init__(self, price: float, depth: float, impact: float, vol: float,
                 rng: np.random.Generator):
        self.price = price
        self.depth = depth        # how much order flow it takes to move the price
        self.impact = impact      # price move for one full "depth" of net buying
        self.vol = vol            # random move per tick
        self.rng = rng
        self.history = [price]

    def clear(self, buy_volume: float, sell_volume: float, drift: float = 0.0,
              impact_mult: float = 1.0) -> float:
        """drift is the background move for this tick (news not about the scandal).

        impact_mult > 1 is used for the opening auction after news that came out while the
        market was closed: all the orders from the night arrive at once, so the price can
        "gap" up or down at the open.
        """
        net = (buy_volume - sell_volume) / self.depth
        # tanh keeps one tick from moving the price too much
        ret = self.impact * impact_mult * math.tanh(net) + drift + self.vol * self.rng.standard_normal()
        self.price *= math.exp(ret)
        self.history.append(self.price)
        return self.price

    def momentum(self, lookback: int) -> float:
        if len(self.history) <= lookback:
            return 0.0
        return math.log(self.history[-1] / self.history[-1 - lookback])

    def ema(self, span: int) -> float:
        h = self.history[-span:]
        w = np.exp(np.linspace(-2, 0, len(h)))
        return float(np.dot(h, w) / w.sum())
