"""Live mode server (Phase 6).

Runs the simulation on demand and sends each tick message to the browser over a
WebSocket (a live two-way connection). The browser can pause, change speed and add its
own "what if" news while the run is playing.

    make live        # then open http://localhost:5173/?live=1  (or http://localhost:8000)

Messages from the browser (JSON):
    {"cmd": "start", "seed": 3, "source": "hand" | "llm", "speed": 10}
    {"cmd": "pause"} / {"cmd": "resume"} / {"cmd": "speed", "value": 25}
    {"cmd": "inject", "title": "...", "text": "...", "retail": 0.5, "pros": -0.3, "value": 0.05}

Messages to the browser: the header, then one tick message per tick (the same format as
a saved run file), plus {"kind": "event", ...} when injected news is added.
"""
from __future__ import annotations

import asyncio
import json
from dataclasses import replace
from pathlib import Path

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse

from sim.data import Event
from sim.run import Config, Simulation, scenario_for
from sim.traders import TYPE_KEYS

DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
RETAIL = ("retail_us", "retail_foreign")
NO_OPINION = ("index_fund", "market_maker")

app = FastAPI(title="Crowd trading simulator, live mode")


def clamp(x: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, float(x)))


def make_event(msg: dict, n: int) -> Event:
    """Turn the browser's "what if" form into a news item with numbers for each trader type."""
    retail, pros = clamp(msg.get("retail", 0), -1, 1), clamp(msg.get("pros", 0), -1, 1)
    value = clamp(msg.get("value", 0), -0.3, 0.3)
    signals = {}
    for k in TYPE_KEYS:
        if k in NO_OPINION:
            continue
        mood = retail if k in RETAIL else pros
        signals[k] = [mood, value]
    title = str(msg.get("title") or "Your news")[:80]
    word = "Good news!" if retail + pros > 0.2 else "Bad news!" if retail + pros < -0.2 else "Hmm..."
    return Event(id=f"whatif_{n}", date="", title=title, text=str(msg.get("text") or "")[:300],
                 status="what if", signals=signals, quotes={k: [word] for k in signals})


@app.get("/api/health")
def health() -> dict:
    return {"ok": True}


@app.websocket("/ws")
async def live(ws: WebSocket) -> None:
    await ws.accept()
    sim: Simulation | None = None
    t, n_ticks, playing, speed, injected = 0, 0, True, 10.0, 0
    try:
        while True:
            # Read any commands that arrived, without waiting when a run is playing
            timeout = None if sim is None or not playing or t >= n_ticks else 0
            try:
                raw = await asyncio.wait_for(ws.receive_text(), timeout) if timeout is None \
                    else await asyncio.wait_for(ws.receive_text(), 0.001)
                msg = json.loads(raw)
            except asyncio.TimeoutError:
                msg = None
            if msg:
                cmd = msg.get("cmd")
                if cmd == "start":
                    cfg = replace(Config(), seed=int(msg.get("seed", Config.seed)),
                                  n_traders=int(clamp(msg.get("traders", Config.n_traders), 500, 20_000)))
                    source = "llm" if msg.get("source") == "llm" else "hand"
                    scenario, label = scenario_for(source, cfg, offline=True, log=lambda *_: None)
                    sim = Simulation(cfg, scenario)
                    n_ticks = len(scenario.days) * cfg.ticks_per_day
                    t, playing, injected = 0, True, 0
                    speed = clamp(msg.get("speed", speed), 1, 200)
                    header = sim.header()
                    header["signals_source"] = label
                    header["live"] = True
                    await ws.send_text(json.dumps(header))
                elif cmd == "pause":
                    playing = False
                elif cmd == "resume":
                    playing = True
                elif cmd == "speed":
                    speed = clamp(msg.get("value", speed), 1, 200)
                elif cmd == "inject" and sim is not None and t < n_ticks:
                    injected += 1
                    entry = sim.inject(make_event(msg, injected), t)
                    entry["date"] = sim.sc.days[min(entry["tick"], n_ticks - 1) // sim.cfg.ticks_per_day]
                    await ws.send_text(json.dumps({"kind": "event", **entry}))
                continue
            if sim is not None and playing and t < n_ticks:
                await ws.send_text(json.dumps(sim.step(t), separators=(",", ":")))
                t += 1
                await asyncio.sleep(1 / speed)
    except WebSocketDisconnect:
        return


@app.get("/{path:path}")
def static(path: str):
    """Serve the built web app (make build) so one command is enough."""
    f = (DIST / path).resolve()
    if path and f.is_file() and DIST in f.parents:
        return FileResponse(f)
    index = DIST / "index.html"
    if index.exists():
        return FileResponse(index)
    return {"error": "Build the web app first: make build"}
