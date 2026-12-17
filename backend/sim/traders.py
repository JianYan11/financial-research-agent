"""Trader types and their habits.

Each row is one kind of trader. The numbers are a first guess and will be tuned
in Phase 7. Words used below:

- share:    part of all traders that are this type
- size:     how big one order is (funds trade much more than one person)
- speed:    chance per tick to hear the news directly (from TV, apps, terminals)
- social:   how much hearing depends on friends who already heard it
- herd:     how much a trader copies the mood of friends each tick
- w_mood:   how much mood (fear or hope) drives the decision
- w_value:  how much "price is below what it is worth" drives the decision
- w_mom:    > 0 follows the trend, < 0 goes against it
- activity: chance per tick to look at the market and maybe trade
- noise:    personal randomness
- lo, hi:   smallest and largest position in units (lo < 0 means short selling)
"""
from __future__ import annotations

TRADER_TYPES: list[dict] = [
    dict(key="retail_us", name="US retail", share=0.50, size=1.0, speed=0.06, social=0.35,
         herd=0.04, w_mood=0.6, w_value=2.2, w_mom=-0.3, activity=0.12, noise=0.35,
         lo=0, hi=6, value_bias=1.08),
    dict(key="retail_foreign", name="Foreign retail", share=0.12, size=1.0, speed=0.02,
         social=0.30, herd=0.04, w_mood=0.6, w_value=2.2, w_mom=-0.3, activity=0.08,
         noise=0.35, lo=0, hi=6, value_bias=1.08),
    dict(key="options", name="Options traders", share=0.12, size=2.0, speed=0.35, social=0.4,
         herd=0.06, w_mood=1.2, w_value=0.6, w_mom=1.5, activity=0.25, noise=0.4,
         lo=-3, hi=4, value_bias=1.0),
    dict(key="short", name="Short sellers", share=0.04, size=6.0, speed=0.5, social=0.3,
         herd=0.02, w_mood=1.3, w_value=0.8, w_mom=0.5, activity=0.2, noise=0.25,
         lo=-6, hi=0, value_bias=0.9),
    dict(key="hedge_fund", name="Hedge funds", share=0.04, size=20.0, speed=0.45, social=0.2,
         herd=0.02, w_mood=1.0, w_value=1.2, w_mom=0.4, activity=0.15, noise=0.25,
         lo=-2, hi=6, value_bias=1.0),
    dict(key="active_fund", name="Active funds", share=0.04, size=25.0, speed=0.15, social=0.2,
         herd=0.01, w_mood=0.6, w_value=1.6, w_mom=0.0, activity=0.06, noise=0.2,
         lo=0, hi=8, value_bias=1.0),
    dict(key="index_fund", name="Index funds", share=0.06, size=40.0, speed=0.1, social=0.1,
         herd=0.0, w_mood=0.0, w_value=0.0, w_mom=0.0, activity=0.01, noise=0.05,
         lo=0, hi=10, value_bias=1.0),
    dict(key="market_maker", name="Market makers", share=0.02, size=15.0, speed=0.9, social=0.0,
         herd=0.0, w_mood=0.0, w_value=3.0, w_mom=-2.0, activity=0.9, noise=0.1,
         lo=-6, hi=6, value_bias=1.0),
    dict(key="crypto_24h", name="24-hour crypto traders", share=0.06, size=2.0, speed=0.7,
         social=0.3, herd=0.05, w_mood=1.3, w_value=0.4, w_mom=1.2, activity=0.3,
         noise=0.4, lo=-4, hi=4, value_bias=1.0),
]

TYPE_KEYS = [t["key"] for t in TRADER_TYPES]

# Short sellers must buy back fast when the price jumps this much in a short time.
SQUEEZE_JUMP = 0.08
