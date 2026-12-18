# Build plan: Nvidia crowd trading simulator

Date: December 17, 2026

## 1. What we are building

A web app that **replays the Jensen Huang incident** (October to December 2026) with thousands of simulated traders.

- Each trader reads the news, has its own money, mood and habits, and decides to **buy, sell or wait**.
- Their orders meet in a simple market, and this makes the Nvidia (NVDA) price.
- We then compare our simulated price with the real price.

The app has two screens:

1. **Tug of war (main screen).** Cartoon sellers pull the price down, cartoon buyers pull it up. The flag on the rope is the price. People who are only watching stand at the top. Faces, jumps, tears and speech bubbles show their mood. This is the design Cris chose.
2. **Stats screen.** Charts of price, the mood of the crowd, how fast news spreads, and who is buying or selling.

**Not in scope for now:** many stocks, real money, live trading, predicting future prices.

## 2. Main ideas (from our research)

| Question | Our answer |
|---|---|
| Who should the traders be? | The groups that really traded NVDA in this event (see section 4). |
| Do we need an LLM (large language model, like Claude) for every trader? | **No.** The LLM reads each news item **once per trader type** and gives numbers (mood, fear, value change). Then thousands of cheap, rule-based traders each add their own noise and decide. This is called a **hybrid** model. |
| How much does one run cost? | About **$0.25** with Claude Haiku 5.5, instead of about $25 or more for one LLM per trader. |
| How do we draw it? | One web app. **PixiJS** draws the cartoon crowd. **ECharts** draws the charts. The Python simulation sends data to the browser through a **WebSocket** (a live connection). |

Research notes (private Claude links, owned by Cris):

- Who traded Nvidia: https://claude.ai/artifact/GJU3onSJKHFHT96e15uTY1
- How to simulate many traders: https://claude.ai/artifact/4psMc9r3PBoDivV2k2D8AN
- Frontend tools: https://claude.ai/artifact/U8EjbdGG1TRBVMdQ2zkWKF
- Chosen design, tug of war mockup: https://claude.ai/artifact/5GxE9VZLrnDDHZnjCULrF1

Papers that use the same idea: SUM "Shared Perception, Individual Decisions" (arXiv 2611.18613), LLM Archetypes (arXiv 2409.10568), TwinMarket (arXiv 2502.01506).

## 3. How the system works

```
 news timeline (JSON)          real NVDA prices (CSV)
        |                               |
        v                               |
 [1] News reader (LLM)                  |
     once per news item x trader type   |
     -> mood, fear, value change, quote |
        |                               |
        v                               |
 [2] Spread of news                     |
     who hears it, and when             |
     (influencers first, friends next) |
        |                               |
        v                               |
 [3] Traders (thousands, rules)         |
     buy / sell / wait + order size     |
        |                               |
        v                               v
 [4] Market (order book) -> price -> [5] Check against real price
        |
        v
 [6] Tick message (JSON), saved to a file and sent by WebSocket
        |
        +--> Tug of war screen (PixiJS)
        +--> Stats screen (ECharts)
```

One **tick** is one step of time. Plan: 10 ticks per trading day, about 50 trading days, so about 500 ticks per run.

### Tick message (the contract between backend and frontend)

Both screens read the same messages, so they always match. A run file is a JSON array with one message per line.

The **first line** is a header. It lists things that do not change: the trading days, the news events, the real prices, the trader types, and the cartoon people (`agents`, each with an `id` and a `type`).

Every **other line** is one tick. To keep the file small, each cartoon is a short list `[mood, team, heard, say]`, in the same order as the header's `agents`:

```json
{
  "kind": "tick", "t": 212, "day": "2026-11-12", "price": 164.10, "volume": 812.0,
  "news": "resigns", "news_now": false,
  "agents": [[60, 1, 1, "Buy the dip!"], [-35, -1, 1, null]],
  "stats": {
    "heard_pct": 0.63,
    "heard_by_type": {"retail_us": 0.41, "options": 0.97},
    "buyers": 412, "sellers": 227, "watchers": 361,
    "buy_money": 0.18, "sell_money": 0.24,
    "by_type": {"retail_us": [0.1, 0.7]},
    "mood_hist": [0.01, 0.03, 0.08, 0.2, 0.3, 0.2, 0.1, 0.05, 0.02, 0.01],
    "mood_mean": -0.05, "fear_greed": 47, "short_units": 1200
  }
}
```

- `mood` is -100 (panic) to +100 (very happy).
- `team` is -1 (wants to sell), 0 (watching), 1 (wants to buy).
- `heard` is 1 when this person has heard the latest news.
- `say` is a short speech bubble, or `null`.
- `by_type` gives [share selling, share buying] for each trader type.

The screen draws at most a few hundred cartoon people. If the simulation has more traders, **one cartoon stands for a group** (for example, one figure = 1,000 retail investors).

## 4. Trader types (first version)

Shares are a starting guess. We tune them in Phase 5.

| Type | Share of traders | How they act | Hears news |
|---|---|---|---|
| US retail dip-buyers | large | Buy when price falls, follow friends and social media | Medium speed |
| Foreign retail (for example Korea) | small | Like US retail, but news arrives later (time zones) | Slow |
| Options traders | medium | Fast, big swings, follow momentum | Fast |
| Short sellers | small | Bet on a fall. Must buy back fast if price jumps (**short squeeze**) | Fast |
| Hedge funds | small, big money | Sell on risk, buy back when risk is gone | Fast |
| Active fund managers | small, big money | Slow, careful, follow value | Slow |
| Passive index funds | small, very big money | Almost never react to news | Do not react |
| Market makers | very few | Always offer to buy and sell, keep the market working | Instant |
| 24-hour crypto traders | very few | Can trade on weekends (the first news came on a Sunday) | Fast |

**News makers** (do not trade, but create events): newspapers, Nvidia's board, the government, analysts.

## 5. The news timeline we will replay

From the research. "Real price" is the reported closing price.

| # | Date (2026) | Event | Real price |
|---|---|---|---|
| 1 | Oct 6 | Record high | about $239 |
| 2 | Oct 29 | First NYT report about the CEO | starts to slide |
| 3 | Nov 6-7 | Spy claims in the news (not proven) | falling |
| 4 | Nov 8 (Sun) | Huang admits an affair, board starts an investigation | market closed |
| 5 | Nov 9 | Lawsuit filed | $178.67 (-4%) |
| 6 | Nov 12 | Huang resigns, retail rushes to buy | about $164 |
| 7 | Nov 20 | Report of an SEC (US market regulator) look at accounting | -14% in one day |
| 8 | Nov 23 | Huang comes back as CEO | $165.05 (+31.5%) |
| 9 | Dec 14-15 | More affair reports | $119.22 |

Important: part of the fall came from other reasons (worries about the whole AI sector, earnings). We add a small "background market" signal so the simulation does not blame all of it on the scandal.

## 6. Tech choices

| Part | Tool |
|---|---|
| Simulation | Python 3.12, NumPy (fast math for many traders at once) |
| LLM | Claude Haiku 5.5 through the Anthropic API. Results are saved (cached), so a replay costs nothing |
| Server | FastAPI with a WebSocket |
| Frontend | React + TypeScript + Vite |
| Tug of war screen | PixiJS v8 (through @pixi/react) |
| Stats screen | Apache ECharts 6 (through echarts-for-react) |
| Tests | pytest (Python), Vitest (frontend) |

### Folder layout

```
backend/
  sim/
    market.py        # order book and price
    traders.py       # trader types and rules
    spread.py        # who hears the news, and when
    news_reader.py   # LLM: news -> numbers, with cache
    run.py           # main loop, writes tick messages
  api/
    server.py        # FastAPI + WebSocket, play / pause / speed
  tests/
data/
  events.json        # the news timeline
  nvda_prices.csv    # real daily prices
  llm_cache/         # saved LLM answers
  runs/              # saved runs, for replay
frontend/
  src/
    screens/TugOfWar/   # PixiJS crowd
    screens/Stats/      # ECharts charts
    lib/ticks.ts        # reads tick messages (file or WebSocket)
docs/
  PLAN.md
```

## 7. Build steps

Each phase ends with something we can see and test.

### Phase 0: Set up (about 1 day)
- Create the folders above, Python and Node project files, and a simple README on how to run.
- Add GitHub Actions to run tests on every pull request.
- **Done when:** `make test` (or similar) runs and passes on an empty project.

### Phase 1: Data (about 2 days)
- Write `data/events.json` with the 9 events: date, title, short text, source link, "proven or not".
- Write `data/nvda_prices.csv` with real daily prices from early October to mid December 2026.
- **Done when:** a small script can plot the real price with the event dots.

### Phase 2: Simple simulation, no LLM (about 4 days)
- Market: a simple order book (list of buy and sell offers) with market makers.
- Traders: the types in section 4, each with cash, shares, risk level, mood and noise.
- News is typed in by hand as numbers for now (for example, "Huang resigns: mood -0.5 for funds, +0.6 for retail").
- Spread of news: a social network. Influencers hear first, others hear from friends later.
- Output: tick messages saved to `frontend/public/runs/latest.json` (a JSON array, one message per line).
- **Done when:** a run of 500 ticks with 10,000 traders finishes in under 1 minute, and the price goes down on bad news and up on good news.

### Phase 3: Stats screen (about 3 days)
- Build the stats screen first, because it helps us check the model.
- Charts: price vs real price with news markers, mood histogram over time, "% who heard the news" per trader type (S-shaped curves), buy/sell bars per trader type, headline numbers (price change, buyers, sellers, fear-and-greed).
- Reads a saved run file.
- **Done when:** we can open a saved run and see all charts move with a time slider.

### Phase 4: Tug of war screen (about 5 days)
- Rebuild the chosen mockup in PixiJS: rope, price flag, sellers on the left, buyers on the right, watchers at the top.
- Lively characters: walking, pulling, cheering, panic shaking, falling over when their side loses, speech bubbles, "!" when they hear the news.
- Costumes per type (cap for retail, headset for options, sunglasses for shorts, suit and tie for funds).
- Price timeline at the bottom: click a news dot to jump there.
- Play, pause and speed buttons.
- **Done when:** a saved run plays smoothly (60 frames per second on a normal laptop) and matches the stats screen.

### Phase 5: LLM news reader (about 3 days)
- For each news item and each trader type, ask Claude Haiku 5.5 for: mood (-1 to +1), surprise, change in long-term value, and a short quote for speech bubbles.
- Save every answer in `data/llm_cache/` so we pay only once.
- Reduce "look-ahead bias" (the LLM may already know what happened): hide real dates and the final outcome in the prompt.
- **Done when:** the simulation runs from the real news text, and a full run costs under $1.

### Phase 6: Live mode (about 3 days)
- FastAPI server runs the simulation and sends tick messages over WebSocket.
- Both screens can read a live run or a saved run.
- Add a "what if" button: inject your own news (for example, "Huang never comes back") and watch the crowd react.
- **Done when:** we can start a run from the browser and watch it live.

### Phase 7: Tune and check (about 4 days)
- Tune a few numbers (trader shares, how fast news spreads, how strong herding is) so the simulated price follows the real price.
- Score: the average gap between simulated and real closing prices, and whether each big move has the right direction.
- Check known facts: retail mostly bought on Nov 12 (about 5 buys for 1 sell at Fidelity), shorts gained in the fall and lost in the Nov 23 jump.
- Run many times with different random seeds, and show the range.
- **Done when:** the direction of each big move is right, and the simulated price stays near the real one (target: average gap under 10%).

### Phase 8: Polish and demo (about 2 days)
- Add a "story mode" that plays the whole incident with short captions.
- Clean the README, add screenshots and a short GIF.
- **Done when:** a new person can run the demo with 2 or 3 commands.

**Total: about 6 weeks for one person.** Phases 3 and 4 (frontend) can run at the same time as Phases 2 and 5 (backend) if two people work on it.

## 8. Risks and how we handle them

| Risk | What we do |
|---|---|
| The LLM already knows what happened (look-ahead bias) | Hide dates and outcomes in prompts. Test with a fake company name. |
| LLM answers are too similar | Different prompts per trader type, plus personal noise for each trader. |
| The model cannot predict the exact price | We say clearly that it shows **how** the crowd reacts, not an exact forecast. |
| Some facts are not proven (spy claims, SEC review) | Mark them as "reported" in `events.json` and in the app. |
| Too many characters make the screen slow | One cartoon stands for a group. Limit drawn people to a few hundred. |
| Other market news also moved the price | Add a small background market signal. |
| API cost grows | Cache all LLM answers. Use Haiku. Replays cost nothing. |

## 9. Status (December 18, 2026)

| Phase | Status |
|---|---|
| 0. Set up | Done: folders, `Makefile`, tests, GitHub Actions |
| 1. Data | Done: 9 news events and real closing prices (some prices are derived from reported % moves, marked in the file) |
| 2. Simple simulation | Done: 10,000 traders, 9 types, social network, price-impact market with an opening jump for night news |
| 3. Stats screen | Done: price with the range over 30 seeds, mood, news spread, buy/sell, fit table, fact check |
| 4. Tug of war screen | Done (PixiJS) |
| 5. LLM news reader | Done: answers saved in `data/llm_cache/`, calibrated in `calibrate.py` (5.2% gap) |
| 6. Live mode | Done: FastAPI + WebSocket server, "what if" news from the browser; 4 ready-made what-if runs on the website |
| 7. Tune and check | Done: average gap 4.4% over 30 seeds (target was under 10%), all 8 fact checks pass |
| 8. Polish and demo | Done: story mode, README with screenshots, `make demo` |

## 10. First tasks (original list)

1. Phase 0 set up.
2. Write `events.json` and `nvda_prices.csv` (Phase 1).
3. Agree on the tick message format in section 3.
4. Start Phase 2 (simulation) and Phase 3 (stats screen) in parallel, using a small fake run file for the frontend.
