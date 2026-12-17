"""Load the news timeline and real prices, and build the trading calendar."""
from __future__ import annotations

import csv
import datetime as dt
import json
from dataclasses import dataclass, field
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parents[2] / "data"


@dataclass
class Event:
    id: str
    date: str
    title: str
    text: str
    status: str
    signals: dict[str, list[float]]
    quotes: dict[str, list[str]] = field(default_factory=dict)
    before_open: bool = False  # came out while the market was closed
    tick: int = 0  # first tick when traders can hear it


@dataclass
class Scenario:
    ticker: str
    start_price: float
    drift_by_day: list[float]   # background move for each trading day
    days: list[str]
    events: list[Event]
    real_prices: list[dict]
    background: list[dict] = field(default_factory=list)


def trading_days(start: str, end: str, holidays: list[str]) -> list[str]:
    d = dt.date.fromisoformat(start)
    last = dt.date.fromisoformat(end)
    out = []
    while d <= last:
        if d.weekday() < 5 and d.isoformat() not in holidays:
            out.append(d.isoformat())
        d += dt.timedelta(days=1)
    return out


def load_scenario(ticks_per_day: int, data_dir: Path = DATA_DIR) -> Scenario:
    raw = json.loads((data_dir / "events.json").read_text())
    days = trading_days(raw["start_date"], raw["end_date"], raw.get("holidays", []))
    events = []
    for e in raw["events"]:
        ev = Event(**{k: e[k] for k in ("id", "date", "title", "text", "status", "signals")},
                   quotes=e.get("quotes", {}), before_open=e.get("before_open", False))
        if ev.date not in days:
            ev.before_open = True
        # News on a weekend or holiday reaches the market at the next trading day's open.
        day_idx = next(i for i, d in enumerate(days) if d >= ev.date)
        ev.tick = day_idx * ticks_per_day
        events.append(ev)
    events.sort(key=lambda e: e.tick)

    real = []
    with open(data_dir / "nvda_prices.csv") as f:
        for row in csv.DictReader(f):
            if row["date"] in days:
                idx = days.index(row["date"])
                real.append({"date": row["date"], "tick": (idx + 1) * ticks_per_day - 1,
                             "price": float(row["close"]), "source": row["source"]})
    drift = [0.0] * len(days)
    for period in raw.get("background", {}).get("periods", []):
        for i, d in enumerate(days):
            if period["from"] <= d <= period["to"]:
                drift[i] += period["drift_per_day"]
    return Scenario(raw["ticker"], raw["start_price"], drift, days, events, real,
                    raw.get("background", {}).get("periods", []))
