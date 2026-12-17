"""LLM news reader: turns the text of each news item into numbers for each trader type.

This runs once, BEFORE the simulation. It is not part of the website, so it never
makes the website slower.

- One request per news item (9 in total), sent at the same time.
- Each answer is saved in data/llm_cache/. The next run reads the saved answer and
  does not call the LLM again, so it is free and takes no time.
- To reduce "look-ahead bias" (the LLM may already know what happened later), the
  prompt has no dates, hides prices and % moves, and shows only the news up to that day.

Credentials: run `ant auth login` once, or set ANTHROPIC_API_KEY.
"""
from __future__ import annotations

import hashlib
import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from pydantic import BaseModel, Field

from .data import DATA_DIR, Event
from .traders import TRADER_TYPES

DEFAULT_MODEL = "claude-haiku-5-5"
CACHE_DIR = DATA_DIR / "llm_cache"
PROMPT_VERSION = 1  # change this when the prompt changes, so old answers are not reused

TYPE_NOTES = {
    "retail_us": "Small US investors using apps like Robinhood. Love the company, often 'buy the dip'.",
    "retail_foreign": "Small investors outside the US. Hear news late, follow US retail.",
    "options": "Fast options traders. Bet on big moves both ways, like drama.",
    "short": "Short sellers. Earn money when the price falls, look for bad news.",
    "hedge_fund": "Hedge funds. Fast, careful about risk, cut positions when things are unclear.",
    "active_fund": "Active mutual funds. Slow, care about long-term value and leadership.",
    "index_fund": "Index funds. Must hold the stock; news does not change what they do.",
    "market_maker": "Market makers. Provide prices to both sides; no opinion on news.",
    "crypto_24h": "Traders on 24-hour crypto stock platforms. React first, at night and weekends.",
}

SYSTEM = """You help a stock market simulation. You read one news item about a large US chip company and say how each kind of trader probably feels about it at that moment.

Give, for each trader type:
- mood: from -1 (sure the price will fall) to +1 (sure it will rise). 0 means no change.
- value: how much this type changes what they think one share is really worth, as a fraction. -0.05 means 5% less. Most news moves this between -0.15 and +0.15.
- quotes: 1 to 3 very short speech-bubble lines (at most 4 words each) this trader might say. Use simple words.

Judge only from the news given. Do not use any knowledge of what happened later. Index funds and market makers usually have mood 0 and value 0."""


class TypeSignal(BaseModel):
    type: str = Field(description="The trader type key, exactly as given")
    mood: float
    value: float
    quotes: list[str]


class NewsReading(BaseModel):
    signals: list[TypeSignal]


_MONEY = re.compile(r"[-+−]?\$\d[\d,]*(\.\d+)?")
_PCT = re.compile(r"[-+−]?\d+(\.\d+)?\s?%")


def hide_numbers(text: str) -> str:
    """Hide prices and % moves, which would tell the LLM how the market reacted."""
    return _PCT.sub("[a %]", _MONEY.sub("[a price]", text))


def build_prompt(events: list[Event], j: int) -> str:
    earlier = "\n".join(f"- {e.title}: {hide_numbers(e.text)}" for e in events[:j]) or "- (none)"
    types = "\n".join(f"- {t['key']}: {TYPE_NOTES.get(t['key'], t['name'])}" for t in TRADER_TYPES)
    now = events[j]
    return (f"Earlier news, oldest first:\n{earlier}\n\n"
            f"NEW NEWS ({now.status}): {now.title}. {hide_numbers(now.text)}\n\n"
            f"Trader types:\n{types}\n\nGive one entry for every trader type.")


def _cache_path(event_id: str, model: str, prompt: str, cache_dir: Path) -> Path:
    h = hashlib.sha256(f"{PROMPT_VERSION}|{model}|{SYSTEM}|{prompt}".encode()).hexdigest()[:12]
    return cache_dir / f"{event_id}-{model}-{h}.json"


def _ask(client, model: str, prompt: str) -> dict:
    resp = client.messages.parse(
        model=model,
        max_tokens=4000,
        system=SYSTEM,
        messages=[{"role": "user", "content": prompt}],
        output_format=NewsReading,
        output_config={"effort": "low"},
    )
    if resp.stop_reason == "refusal" or resp.parsed_output is None:
        raise RuntimeError(f"The LLM gave no usable answer (stop reason: {resp.stop_reason})")
    keys = {t["key"] for t in TRADER_TYPES}
    out: dict = {"signals": {}, "quotes": {}}
    for s in resp.parsed_output.signals:
        if s.type not in keys:
            continue
        out["signals"][s.type] = [round(max(-1.0, min(1.0, s.mood)), 3),
                                  round(max(-0.3, min(0.3, s.value)), 3)]
        quotes = [q.strip() for q in s.quotes if q.strip()][:3]
        if quotes:
            out["quotes"][s.type] = quotes
    out["usage"] = {"input_tokens": resp.usage.input_tokens, "output_tokens": resp.usage.output_tokens}
    return out


def read_news(events: list[Event], model: str = DEFAULT_MODEL, cache_dir: Path = CACHE_DIR,
              offline: bool = False, log=print) -> list[Event]:
    """Fill each event's signals and quotes from the LLM (or from the saved answers).

    With offline=True, only saved answers are used; a missing answer is an error.
    """
    cache_dir.mkdir(parents=True, exist_ok=True)
    prompts = [build_prompt(events, j) for j in range(len(events))]
    paths = [_cache_path(e.id, model, p, cache_dir) for e, p in zip(events, prompts)]
    missing = [j for j, path in enumerate(paths) if not path.exists()]

    if missing:
        if offline:
            raise RuntimeError(f"No saved LLM answer for: {', '.join(events[j].id for j in missing)}")
        import anthropic  # only needed when we really call the LLM

        client = anthropic.Anthropic()
        log(f"Asking {model} about {len(missing)} news item(s), all at the same time...")
        with ThreadPoolExecutor(max_workers=len(missing)) as pool:
            answers = list(pool.map(lambda j: _ask(client, model, prompts[j]), missing))
        for j, ans in zip(missing, answers):
            ans["event"], ans["model"], ans["prompt"] = events[j].id, model, prompts[j]
            paths[j].write_text(json.dumps(ans, indent=1, ensure_ascii=False) + "\n")
    log(f"LLM news reader: {len(events) - len(missing)} saved answer(s) reused, {len(missing)} new.")

    for ev, path in zip(events, paths):
        ans = json.loads(path.read_text())
        ev.signals = ans["signals"]
        ev.quotes = ans["quotes"] or ev.quotes
    return events
