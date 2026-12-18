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
PROMPT_VERSION = 2  # change this when the prompt changes, so old answers are not reused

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
- mood: how this NEW news changes what they expect the price to do next, from -1 (sure it will fall) to +1 (sure it will rise). Score only the change this news brings, not how good the general situation already is: news that only describes how things stand, with nothing new, gets a mood near 0.
- value: how much this NEW news changes what this type thinks one share is really worth, as a fraction. -0.05 means 5% less. Use this scale:
  - small or unconfirmed news, or news traders already expected: 0 to 0.04 either way
  - confirmed, serious news about the CEO or the company: 0.05 to 0.12
  - very big news, such as an official finding against the company, the CEO leaving or coming back, or a scandal that clearly grows: 0.12 to 0.25
- quotes: 1 to 3 very short speech-bubble lines (at most 4 words each) this trader might say. Use simple words.

Use the whole scale. Traders who react strongly by nature (short sellers, options traders, 24-hour crypto traders) should get stronger mood than slow, long-term funds, and big news should get a mood of 0.6 or more in size for them. Do not soften the numbers to be safe: a too-small number is as wrong as a too-big one.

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
              offline: bool = False, log=print, agents: int = 0) -> list[Event]:
    """Fill each event's signals and quotes from the LLM (or from the saved answers).

    agents=0: one request per news item answers for all trader types.
    agents=N: a panel of N different people per trader type, each asked alone (see read_news_panel).
    With offline=True, only saved answers are used; a missing answer is an error.
    """
    if agents > 0:
        return read_news_panel(events, agents, model=model, cache_dir=cache_dir, offline=offline, log=log)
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


# ---------------------------------------------------------------------------
# Panel mode: many agents per trader type
#
# Instead of one request that answers for every trader type, each news item is put to a
# panel of N different people per trader type, each asked alone. A type's mood and value
# are the average of its panel, so one odd answer matters less, and the quotes come from
# different people. Index funds and market makers are not asked: they stay at 0.
# ---------------------------------------------------------------------------

PANEL_VERSION = 1  # change this when the panel prompt or personas change
PANEL_WORKERS = 16  # requests in flight at the same time
FIXED_TYPES = {"index_fund", "market_maker"}

AGENT_SYSTEM = """You play one trader in a stock market simulation. You read one news item about a large US chip company and say how YOU feel about it at that moment, as the person described.

Give:
- mood: how this NEW news changes what you expect the price to do next, from -1 (sure it will fall) to +1 (sure it will rise). Score only the change this news brings, not how good the general situation already is: news that only describes how things stand, with nothing new, gets a mood near 0.
- value: how much this NEW news changes what you think one share is really worth, as a fraction. -0.05 means 5% less. Use this scale:
  - small or unconfirmed news, or news you already expected: 0 to 0.04 either way
  - confirmed, serious news about the CEO or the company: 0.05 to 0.12
  - very big news, such as an official finding against the company, the CEO leaving or coming back, or a scandal that clearly grows: 0.12 to 0.25
- quote: one very short speech-bubble line (at most 4 words) you might say. Use simple words.

Answer as this one person, with their habits and their position, not as an average trader. Use the whole scale: do not soften the numbers to be safe, a too-small number is as wrong as a too-big one.

Judge only from the news given. Do not use any knowledge of what happened later."""

# Traits mixed into each panel member, so the N people of one type are different people.
_HORIZON = ["trades within days", "holds for a few months", "holds for years"]
_RISK = ["cautious, hates losses", "bold, likes big bets", "calm, middle of the road"]
_NEWS = ["reads headlines on social media", "reads full news reports",
         "listens to friends and online forums", "watches the price more than the news"]
_POSITION = ["owns a lot of the stock", "owns a little of the stock", "owns none right now"]


def persona(type_key: str, i: int) -> str:
    """The i-th panel member of a type: same for every run, so answers can be reused.

    Walks the 108 trait mixes in a fixed order (step 41, which shares no factor with 108),
    starting at a place set by the type, so the first 108 people of a type are all different.
    """
    start = int(hashlib.sha256(type_key.encode()).hexdigest(), 16) % 108
    c = (start + 41 * i) % 108
    position = (["has a big short position", "has a small short position", "has no position yet"]
                if type_key == "short" else _POSITION)
    parts = [_HORIZON[c % 3], _RISK[c // 3 % 3], _NEWS[c // 9 % 4], position[c // 36]]
    return f"Person {i + 1}: " + "; ".join(parts) + "."


class AgentReading(BaseModel):
    mood: float
    value: float
    quote: str


def build_agent_prompt(events: list[Event], j: int, type_key: str, i: int) -> str:
    earlier = "\n".join(f"- {e.title}: {hide_numbers(e.text)}" for e in events[:j]) or "- (none)"
    now = events[j]
    note = TYPE_NOTES.get(type_key, type_key)
    return (f"Earlier news, oldest first:\n{earlier}\n\n"
            f"NEW NEWS ({now.status}): {now.title}. {hide_numbers(now.text)}\n\n"
            f"Who you are: {note}\n{persona(type_key, i)}")


def _ask_agent(client, model: str, prompt: str) -> dict:
    resp = client.messages.parse(
        model=model,
        max_tokens=2000,
        system=AGENT_SYSTEM,
        messages=[{"role": "user", "content": prompt}],
        output_format=AgentReading,
        output_config={"effort": "low"},
    )
    if resp.stop_reason == "refusal" or resp.parsed_output is None:
        raise RuntimeError(f"The LLM gave no usable answer (stop reason: {resp.stop_reason})")
    a = resp.parsed_output
    return {"mood": round(max(-1.0, min(1.0, a.mood)), 3), "value": round(max(-0.3, min(0.3, a.value)), 3),
            "quote": a.quote.strip(), "usage": [resp.usage.input_tokens, resp.usage.output_tokens]}


def _panel_path(event_id: str, model: str, agents: int, prompts: list[str], cache_dir: Path) -> Path:
    h = hashlib.sha256(f"{PANEL_VERSION}|{model}|{AGENT_SYSTEM}|{'||'.join(prompts)}".encode()).hexdigest()[:12]
    return cache_dir / f"{event_id}-{model}-panel{agents}-{h}.json"


def _summarize(answers: dict[str, list[dict]]) -> dict:
    """Average each type's panel; keep the spread and a few quotes from different people."""
    out: dict = {"signals": {k: [0.0, 0.0] for k in FIXED_TYPES}, "quotes": {}, "spread": {}}
    for k, rows in answers.items():
        moods = [r["mood"] for r in rows]
        vals = [r["value"] for r in rows]
        m, v = sum(moods) / len(moods), sum(vals) / len(vals)
        out["signals"][k] = [round(m, 3), round(v, 4)]
        out["spread"][k] = [round((sum((x - m) ** 2 for x in moods) / len(moods)) ** 0.5, 3),
                            round((sum((x - v) ** 2 for x in vals) / len(vals)) ** 0.5, 4)]
        quotes = []
        for r in rows:
            q = r["quote"]
            if q and q not in quotes:
                quotes.append(q)
        if quotes:
            out["quotes"][k] = quotes[:3]
    return out


def read_news_panel(events: list[Event], agents: int, model: str = DEFAULT_MODEL,
                    cache_dir: Path = CACHE_DIR, offline: bool = False, log=print) -> list[Event]:
    """Ask `agents` people per trader type about each news item, alone, and average them.

    Requests: len(events) x (trader types that react to news) x agents. Each news item's
    panel is saved as one file once all its answers are in; the next run reuses it.
    """
    cache_dir.mkdir(parents=True, exist_ok=True)
    asked = [t["key"] for t in TRADER_TYPES if t["key"] not in FIXED_TYPES]
    jobs = {j: [(k, i, build_agent_prompt(events, j, k, i)) for k in asked for i in range(agents)]
            for j in range(len(events))}
    paths = {j: _panel_path(events[j].id, model, agents, [p for _, _, p in jobs[j]], cache_dir) for j in jobs}
    missing = [j for j in jobs if not paths[j].exists()]

    if missing:
        if offline:
            raise RuntimeError(f"No saved LLM panel for: {', '.join(events[j].id for j in missing)}")
        import anthropic  # only needed when we really call the LLM

        client = anthropic.Anthropic(max_retries=8)  # retries wait and back off on rate limits
        n = sum(len(jobs[j]) for j in missing)
        log(f"Asking {model}: {len(missing)} news item(s) x {len(asked)} trader types x {agents} agents "
            f"= {n} requests, {PANEL_WORKERS} at a time...")
        failed = []
        with ThreadPoolExecutor(max_workers=PANEL_WORKERS) as pool:
            futures = {j: [(k, pool.submit(_ask_agent, client, model, p)) for k, _, p in jobs[j]]
                       for j in missing}
            done = 0
            for j in missing:
                try:
                    answers: dict[str, list[dict]] = {}
                    usage = [0, 0]
                    for k, f in futures[j]:
                        a = f.result()
                        usage = [usage[0] + a["usage"][0], usage[1] + a["usage"][1]]
                        answers.setdefault(k, []).append({x: a[x] for x in ("mood", "value", "quote")})
                except Exception as exc:  # keep the other news items' panels
                    failed.append(f"{events[j].id}: {exc}")
                    continue
                out = _summarize(answers)
                out.update(event=events[j].id, model=model, agents=agents, usage=usage,
                           personas={k: [persona(k, i) for i in range(agents)] for k in asked},
                           answers=answers, prompt_example=jobs[j][0][2])
                paths[j].write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
                done += 1
                log(f"  {events[j].id}: panel saved ({done}/{len(missing)})")
        if failed:
            raise RuntimeError("Some panels failed (the others are saved; run again to retry):\n  "
                               + "\n  ".join(failed))
    log(f"LLM panel: {len(events) - len(missing)} saved panel(s) reused, {len(missing)} new.")

    for j, ev in enumerate(events):
        ans = json.loads(paths[j].read_text())
        ev.signals = ans["signals"]
        ev.quotes = ans["quotes"] or ev.quotes
    return events
