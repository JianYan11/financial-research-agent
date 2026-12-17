import { useEffect, useState } from "react";
import { eventIndexAt, loadRun, type Run } from "./lib/run";
import { usePlayer } from "./lib/player";
import TugOfWar from "./screens/TugOfWar/TugOfWar";
import Stats from "./screens/Stats/Stats";
import Timeline from "./components/Timeline";

const RUN_URL = new URLSearchParams(location.search).get("run") ?? "runs/latest.json";
const STATUS_WORD = { confirmed: "Confirmed", reported: "Reported by news outlets", alleged: "Not proven" };

export default function App() {
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { loadRun(RUN_URL).then(setRun, (e) => setError(String(e))); }, []);
  if (error) return <div className="wrap"><h1>Could not load the simulation</h1><p>{error}</p><p>Run <code>make sim</code> first.</p></div>;
  if (!run) return <div className="wrap"><p>Loading the simulation...</p></div>;
  return <Main run={run} />;
}

function Main({ run }: { run: Run }) {
  const player = usePlayer(run.ticks.length);
  const [tab, setTab] = useState<"tug" | "stats">("tug");
  const tick = Math.max(0, Math.min(run.ticks.length - 1, Math.floor(player.t || 0)));
  const ev = run.header.events[eventIndexAt(run.header.events, tick)];
  const day = new Date(run.ticks[tick].day + "T12:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

  return (
    <div className="wrap">
      <header>
        <div>
          <h1>The Jensen Huang affair: a crowd simulation</h1>
          <p className="sub">{run.header.config.n_traders.toLocaleString()} simulated traders react to the real news about Nvidia (NVDA), October to December 2026.</p>
        </div>
        <nav role="tablist">
          <button role="tab" aria-selected={tab === "tug"} className={tab === "tug" ? "on" : ""} onClick={() => setTab("tug")}>Tug of war</button>
          <button role="tab" aria-selected={tab === "stats"} className={tab === "stats" ? "on" : ""} onClick={() => setTab("stats")}>Stats</button>
        </nav>
      </header>

      <div className="news">
        <span className="day">{day}</span>
        <b>{ev.title}</b>
        <span className={`status ${ev.status}`}>{STATUS_WORD[ev.status]}</span>
        <p>{ev.text}</p>
      </div>

      {tab === "tug" ? <TugOfWar run={run} t={player.t} /> : <Stats run={run} t={player.t} onSeek={player.setT} />}

      <div className="controls">
        <button onClick={() => {
          if (!player.playing && tick >= run.ticks.length - 1) player.setT(0);
          player.setPlaying(!player.playing);
        }}>{player.playing ? "Pause" : "Play"}</button>
        <label>Speed
          <select value={player.speed} onChange={(e) => player.setSpeed(+e.target.value)}>
            <option value={2}>Slow</option><option value={4}>Normal</option><option value={10}>Fast</option><option value={25}>Very fast</option>
          </select>
        </label>
        <Timeline run={run} t={player.t} onSeek={player.setT} />
      </div>
      <p className="note">The story and the real prices come from news reports. The simulated price comes from the trader model; it shows how a crowd can react, not an exact forecast. {run.header.signals_source?.startsWith("llm:")
          ? `Mood numbers for each news item were written by an LLM (${run.header.signals_source.slice(4)}) from the news text, once, before the simulation.`
          : "Mood numbers for each news item are hand-typed."}</p>
    </div>
  );
}
