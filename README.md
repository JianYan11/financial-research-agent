# financial-research-agent

A multi-agent simulator that replays the 2026 Jensen Huang incident and shows how thousands of traders (small investors, funds, short sellers and others) push the Nvidia stock price up and down.

It has two screens:

- **Tug of war:** cartoon sellers pull the price down, cartoon buyers pull it up. The flag on the rope is the price. Click a person to see who they are.
- **Stats:** simulated vs real price (with the range over 30 random runs), the mood of the crowd, how fast news spreads, who wants to buy or sell, how close the price is, and a fact check.

And three ways to watch:

- **Story mode:** plays the whole incident and stops at each news item with a short caption.
- **What if runs:** pick a changed story in the "Run" menu, for example "Huang never comes back" or "No scandal at all".
- **Live mode:** a small Python server runs the simulation while you watch, and you can add your own news ("what if a huge chip order comes in?").

See the build plan: [docs/PLAN.md](docs/PLAN.md)

![Tug of war screen](docs/images/tug-of-war.png)

## Website

The app is online at https://jianyan11.github.io/financial-research-agent/ . Every change merged into `main` updates it (see `.github/workflows/pages.yml`).

## Run it

You need Python 3.11+ and Node.js 20+.

```bash
make install   # install packages
make demo      # build the app and open it with live mode at http://localhost:8000
```

That is all for a demo. Open http://localhost:8000 for the saved runs, or http://localhost:8000/?live=1 for live mode with your own news.

Other commands:

```bash
make runs      # make all saved runs again (main, LLM, what-if), about 30 seconds, no API key needed
make dev       # web app with hot reload at http://localhost:5173 (with `make live` for live mode)
make tune      # search for better model settings (about 10 minutes)
make test      # run all tests
```

The saved runs are in the repo, so `make dev` and the website work without running anything.

### Let an LLM read the news (optional)

```bash
ant auth login     # or set ANTHROPIC_API_KEY
make sim-llm       # Claude Haiku 5.5 reads the 9 news items, then the simulation runs (saves runs/llm.json)
```

This does **not** make the website slower. The LLM (large language model) runs only once, before the simulation, with 9 requests sent at the same time (about 10 to 20 seconds, less than 1 cent with Haiku). Each answer is saved in `data/llm_cache/`, so the next `make sim-llm` reuses it, costs nothing and takes about 2 seconds. The website only plays the saved run file, as before. Use `--llm-model claude-opus-5-5` for a stronger model, and `--offline` to never call the API.

## How it works (short)

1. `data/events.json` has the 9 news items. For each trader type it has two hand-typed numbers: **mood** (fear or hope) and **value** (how much the news changes what the stock is worth). With `make sim-llm`, an LLM (large language model) writes these numbers and the speech-bubble lines from the news text instead (see `backend/sim/news_reader.py`).
2. News spreads through a social network. Fast traders (options, crypto, hedge funds) hear first. Retail investors often hear later, from friends.
3. 10,000 traders of 9 types each decide to buy, sell or wait, from their mood, the gap between price and value, recent price moves and some personal noise.
4. A simple market turns more buying into a higher price and more selling into a lower price.
5. Each step (a "tick", 10 per trading day) is saved as one JSON line, and the web app plays it back.

| Folder | What is inside |
|---|---|
| `backend/sim/` | The simulation in Python (`run.py` is the main loop, `tune.py` tuning, `calibrate.py` LLM calibration, `whatif.py` what-if runs) |
| `backend/api/` | Live mode server (FastAPI + WebSocket) |
| `backend/tests/` | Tests for the simulation |
| `data/` | News timeline, real prices, what-if stories, saved LLM answers |
| `frontend/` | The web app (React, PixiJS for the tug of war, ECharts for stats) |
| `docs/` | The plan |

## How close is it to the real price?

We measure the **average gap** between the simulated and the real closing price on the 11 days with a known real price. One random seed can be lucky, so we always give the average over **30 runs with different random seeds**, and the website shows a **typical** run (the one with the middle gap), not the best one.

| Run | Average gap (30 seeds) | Before |
|---|---|---|
| Hand-typed news numbers (`latest.json`) | **4.4%** (2.5% to 9.0%) | about 11% (7.9% for the one seed shown) |
| News read by an LLM, calibrated (`llm.json`) | **5.2%** (3.5% to 9.9%) | 21.8% |

All 8 fact checks pass (on the Stats tab): the direction of the 5 big moves, small investors buying on Nov 12, short sellers gaining in the fall and losing when Huang returns. The Nov 23 jump is +27% in the model (real +31.5%), and the SEC day is -12% (real -14%).

What changed in the tuning (Phase 7):

- **Opening jump.** News that comes out while the market is closed (the Sunday affair news, Huang's return) now hits the price all at once at the open, like a real opening auction.
- **Background news changes beliefs too.** AI-sector worries now also lower what traders think a share is worth, so dip-buyers stop fighting every background fall.
- **Weaker market makers,** which were pushing back too hard against big moves.
- `python -m sim.tune` searches 11 settings over 8 seeds, then checks the best on 30 new seeds.

**LLM calibration** (`backend/sim/calibrate.py`): the LLM's raw numbers gave a 21.8% gap. Two fixes: (1) for short sellers, the LLM often wrote how *happy* they are (bad news = happy) instead of which way they expect the price to go, so when all other professional traders agree on a direction, short sellers follow it; (2) one mood scale (x0.5) and one value scale (x2.5) for all news. These 2 numbers are fitted **only on prices up to Nov 20**; on the later days (Huang returns, December), which the fit never saw, the gap is 5.6%. So the LLM still decides which news is good or bad, for whom, and how much. `python -m sim.tune --llm` repeats this.

The model shows **how** a crowd can react to news. It is not a forecast, and part of the fall is "background" (AI sector worries, earnings), written in `data/events.json`.

## Live mode and what-if news

`make demo` (or `make live` + `make dev`) starts `backend/api/server.py`, a FastAPI server. The browser connects by WebSocket (a live two-way connection) at `/ws`, gets the ticks as they are made, and can pause, change speed or **send its own news**: a headline and how small investors and professionals feel about it. The public website cannot run Python, so it shows the 4 ready-made what-if runs from `data/whatif.json` instead (`make whatif`).

![Live mode with what-if news](docs/images/live-what-if.png)
