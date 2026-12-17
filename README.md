# financial-research-agent

A multi-agent simulator that replays the 2026 Jensen Huang incident and shows how thousands of traders (small investors, funds, short sellers and others) push the Nvidia stock price up and down.

It has two screens:

- **Tug of war:** cartoon sellers pull the price down, cartoon buyers pull it up. The flag on the rope is the price. Click a person to see who they are.
- **Stats:** simulated vs real price, the mood of the crowd, how fast news spreads, and who wants to buy or sell.

See the build plan: [docs/PLAN.md](docs/PLAN.md)

![Tug of war screen](docs/images/tug-of-war.png)

## Website

The app is online at https://jianyan11.github.io/financial-research-agent/ . Every change merged into `main` updates it (see `.github/workflows/pages.yml`).

## Run it

You need Python 3.11+ and Node.js 20+.

```bash
make install   # install packages
make sim       # run the simulation (about 2 seconds), saves frontend/public/runs/latest.json
make dev       # open http://localhost:5173
make test      # run all tests
```

A saved run is already in the repo, so `make dev` works without `make sim`.

## How it works (short)

1. `data/events.json` has the 9 news items. For each trader type it has two hand-typed numbers: **mood** (fear or hope) and **value** (how much the news changes what the stock is worth). An LLM (large language model) will write these numbers in Phase 5.
2. News spreads through a social network. Fast traders (options, crypto, hedge funds) hear first. Retail investors often hear later, from friends.
3. 10,000 traders of 9 types each decide to buy, sell or wait, from their mood, the gap between price and value, recent price moves and some personal noise.
4. A simple market turns more buying into a higher price and more selling into a lower price.
5. Each step (a "tick", 10 per trading day) is saved as one JSON line, and the web app plays it back.

| Folder | What is inside |
|---|---|
| `backend/sim/` | The simulation in Python (`run.py` is the main loop) |
| `backend/tests/` | Tests for the simulation |
| `data/` | News timeline, real prices |
| `frontend/` | The web app (React, PixiJS for the tug of war, ECharts for stats) |
| `docs/` | The plan |

## How close is it to the real price?

`make sim` prints a table that compares simulated and real closing prices. The saved run has an average gap of about 8%. Other random seeds give about 4% to 12%. Known weak points, to fix in the tuning phase:

- The jump on Nov 23 (Huang returns) is smaller than the real +31.5% in some runs, and in some runs the price rises too much after it.
- Part of the fall is not about the scandal (AI sector worries, earnings). The model adds this as a small "background" move, written in `data/events.json`.

The simulation shows **how** a crowd can react to news. It is not a forecast.
