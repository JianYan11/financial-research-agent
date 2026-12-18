import { useEffect, useRef, useState } from "react";
import { eventIndexAt, loadIndex, loadRun, type Run, type RunInfo } from "./lib/run";
import { usePlayer, type Player } from "./lib/player";
import { liveUrl, useLive, type Live } from "./lib/live";
import { captionFor, STORY_END } from "./lib/story";
import TugOfWar from "./screens/TugOfWar/TugOfWar";
import Stats from "./screens/Stats/Stats";
import Timeline from "./components/Timeline";
import WhatIfPanel from "./components/WhatIfPanel";

const params = new URLSearchParams(location.search);
const STATUS_WORD = { confirmed: "Confirmed", reported: "Reported by news outlets", alleged: "Not proven", "what if": "Made up (what if)" };

export default function App() {
  return params.get("live") ? <LiveApp /> : <SavedApp />;
}

/** Plays saved run files (this is what the public website does). */
function SavedApp() {
  const [index, setIndex] = useState<RunInfo[]>([]);
  const [file, setFile] = useState<string | null>(params.get("run"));
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { loadIndex().then((list) => { setIndex(list); setFile((f) => f ?? list[0]?.file ?? "runs/latest.json"); }); }, []);
  useEffect(() => {
    if (!file) return;
    setRun(null);
    loadRun(file).then(setRun, (e) => setError(String(e)));
  }, [file]);
  if (error) return <div className="wrap"><h1>Could not load the simulation</h1><p>{error}</p><p>Run <code>make sim</code> first.</p></div>;
  if (!run) return <div className="wrap"><p>Loading the simulation...</p></div>;
  return <SavedMain key={file} run={run} index={index} file={file!} onPick={(f) => {
    setFile(f);
    const u = new URL(location.href); u.searchParams.set("run", f); history.replaceState(null, "", u);
  }} />;
}

function SavedMain({ run, index, file, onPick }: { run: Run; index: RunInfo[]; file: string; onPick: (f: string) => void }) {
  const player = usePlayer(run.ticks.length);
  const picker = index.length > 1 && (
    <label className="picker">Run
      <select value={file} onChange={(e) => onPick(e.target.value)}>
        {index.map((r) => <option key={r.file} value={r.file}>{r.title}</option>)}
      </select>
    </label>
  );
  return <Main run={run} player={player} picker={picker} storyAllowed />;
}

/** Live mode: the Python server runs the simulation and streams it here (make live). */
function LiveApp() {
  const live = useLive(liveUrl());
  if (!live.run) {
    return (
      <div className="wrap">
        <h1>Live mode</h1>
        <p>{live.status === "closed"
          ? <>Could not reach the live server. Start it with <code>make live</code> (and <code>make dev</code>), then reload this page. Or <a href="./">watch a saved run</a>.</>
          : "Connecting to the live server..."}</p>
      </div>
    );
  }
  return <LiveMain live={live} run={live.run} />;
}

function LiveMain({ live, run }: { live: Live; run: Run }) {
  const n = run.ticks.length;
  const [follow, setFollow] = useState(true);
  const [manualT, setManualT] = useState(0);
  const [playing, setPlayingState] = useState(true);
  const [speed, setSpeedState] = useState(10);
  const player: Player = {
    t: follow ? n - 1 : manualT, playing, speed,
    setT: (v) => { const c = Math.max(0, Math.min(n - 1, v)); setFollow(c >= n - 1.5); setManualT(c); },
    setPlaying: (p) => { setPlayingState(p); setFollow(true); if (p) live.resume(); else live.pause(); },
    setSpeed: (s) => { setSpeedState(s); live.speed(s); },
  };
  const extra = (
    <>
      <span className={`livebadge ${live.status}`}>{live.status === "open" ? "● LIVE" : "Disconnected"}</span>
      <button onClick={() => { live.start({ seed: Math.floor(Math.random() * 1000), source: "hand", speed }); setFollow(true); setPlayingState(true); }}>Restart</button>
    </>
  );
  return (
    <Main run={run} player={player} picker={extra} liveTotal={run.header.n_ticks}>
      <WhatIfPanel onSend={(w) => { live.inject(w); setFollow(true); }} disabled={live.status !== "open" || n >= run.header.n_ticks} />
    </Main>
  );
}

interface MainProps {
  run: Run; player: Player; picker?: React.ReactNode; storyAllowed?: boolean;
  liveTotal?: number; children?: React.ReactNode;
}

function Main({ run, player, picker, storyAllowed, liveTotal, children }: MainProps) {
  const [tab, setTab] = useState<"tug" | "stats">("tug");
  const tick = Math.max(0, Math.min(run.ticks.length - 1, Math.floor(player.t || 0)));
  const evIdx = eventIndexAt(run.header.events, tick);
  const ev = run.header.events[evIdx];
  const day = new Date(run.ticks[tick].day + "T12:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  const story = useStory(run, player, tick, evIdx);
  const w = run.header.whatif;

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

      {w && <div className="whatifnote"><b>What if:</b> {w.title}. {w.about}</div>}

      <div className="news">
        <span className="day">{day}</span>
        <b>{ev.title}</b>
        <span className={`status ${ev.status.replace(" ", "")}`}>{STATUS_WORD[ev.status]}</span>
        <p>{ev.text}</p>
      </div>

      <div className="stage">
        {tab === "tug" ? <TugOfWar run={run} t={player.t} /> : <Stats run={run} t={player.t} onSeek={player.setT} />}
        {story.caption && (
          <div className="caption" role="status">
            <p>{story.caption}</p>
            <div><button onClick={story.next}>{story.ended ? "Close" : "Next"}</button> <button className="ghost" onClick={story.stop}>Stop story</button></div>
          </div>
        )}
      </div>

      <div className="controls">
        <button onClick={() => {
          if (!player.playing && tick >= run.ticks.length - 1 && !liveTotal) player.setT(0);
          player.setPlaying(!player.playing);
        }}>{player.playing ? "Pause" : "Play"}</button>
        {storyAllowed && <button className={story.on ? "on" : ""} onClick={story.on ? story.stop : story.start}>{story.on ? "Stop story" : "▶ Story mode"}</button>}
        <label>Speed
          <select value={player.speed} onChange={(e) => player.setSpeed(+e.target.value)}>
            <option value={2}>Slow</option><option value={4}>Normal</option><option value={10}>Fast</option><option value={25}>Very fast</option>
          </select>
        </label>
        {picker}
        <Timeline run={run} t={player.t} onSeek={player.setT} total={liveTotal} />
      </div>
      {children}
      <p className="note">The story and the real prices come from news reports. The simulated price comes from the trader model; it shows how a crowd can react, not an exact forecast. {run.header.signals_source?.startsWith("llm:")
          ? `Mood numbers for each news item were written by an LLM (${run.header.signals_source.slice(4)}) from the news text, once, before the simulation, then calibrated (see the Stats tab).`
          : "Mood numbers for each news item are hand-typed."}</p>
    </div>
  );
}

/** Story mode: plays from the start and stops at each news item with a short caption. */
function useStory(run: Run, player: Player, tick: number, evIdx: number) {
  const [on, setOn] = useState(false);
  const [caption, setCaption] = useState<string | null>(null);
  const [ended, setEnded] = useState(false);
  const lastEv = useRef(-1);
  const timer = useRef<number | undefined>(undefined);
  const resume = () => { window.clearTimeout(timer.current); setCaption(null); player.setPlaying(true); };

  useEffect(() => {
    if (!on) return;
    const atEnd = tick >= run.ticks.length - 1;
    if (evIdx !== lastEv.current || atEnd) {
      lastEv.current = evIdx;
      player.setPlaying(false);
      setEnded(atEnd);
      setCaption(atEnd ? STORY_END : captionFor(run.header.events[evIdx]));
      window.clearTimeout(timer.current);
      if (!atEnd) timer.current = window.setTimeout(resume, 7000);
    }
  }, [on, evIdx, tick >= run.ticks.length - 1]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  return {
    on, caption, ended,
    start: () => { lastEv.current = -1; player.setSpeed(10); player.setT(0); setOn(true); },
    stop: () => { window.clearTimeout(timer.current); setOn(false); setCaption(null); },
    next: () => { if (ended) { setOn(false); setCaption(null); } else resume(); },
  };
}
