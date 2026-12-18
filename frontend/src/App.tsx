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
const STATUS_WORD = { confirmed: "已证实", reported: "媒体报道", alleged: "未经证实", "what if": "虚构（假如）" };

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
  if (error) return <div className="wrap"><h1>无法加载模拟</h1><p>{error}</p><p>请先运行 <code>make sim</code>。</p></div>;
  if (!run) return <div className="wrap"><p>正在加载模拟……</p></div>;
  return <SavedMain key={file} run={run} index={index} file={file!} onPick={(f) => {
    setFile(f);
    const u = new URL(location.href); u.searchParams.set("run", f); history.replaceState(null, "", u);
  }} />;
}

function SavedMain({ run, index, file, onPick }: { run: Run; index: RunInfo[]; file: string; onPick: (f: string) => void }) {
  const player = usePlayer(run.ticks.length);
  const picker = index.length > 1 && (
    <label className="picker">模拟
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
        <h1>实时模式</h1>
        <p>{live.status === "closed"
          ? <>无法连接实时服务器。请用 <code>make live</code>（以及 <code>make dev</code>）启动它，然后刷新本页。或者<a href="./">观看已保存的模拟</a>。</>
          : "正在连接实时服务器……"}</p>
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
      <span className={`livebadge ${live.status}`}>{live.status === "open" ? "● 实时" : "已断开"}</span>
      <button onClick={() => { live.start({ seed: Math.floor(Math.random() * 1000), source: "hand", speed }); setFollow(true); setPlayingState(true); }}>重新开始</button>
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
  const day = new Date(run.ticks[tick].day + "T12:00").toLocaleDateString("zh-CN", { month: "long", day: "numeric", weekday: "short" });
  const story = useStory(run, player, tick, evIdx);
  const w = run.header.whatif;

  return (
    <div className="wrap">
      <header>
        <div>
          <h1>黄仁勋风波：一场群体模拟</h1>
          <p className="sub">{run.header.config.n_traders.toLocaleString("zh-CN")} 名模拟交易者对 2026 年 10 月至 12 月有关英伟达（NVDA）的真实新闻作出反应。</p>
        </div>
        <nav role="tablist">
          <button role="tab" aria-selected={tab === "tug"} className={tab === "tug" ? "on" : ""} onClick={() => setTab("tug")}>拔河</button>
          <button role="tab" aria-selected={tab === "stats"} className={tab === "stats" ? "on" : ""} onClick={() => setTab("stats")}>数据</button>
        </nav>
      </header>

      {w && <div className="whatifnote"><b>假如：</b>{w.title}。{w.about}</div>}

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
            <div><button onClick={story.next}>{story.ended ? "关闭" : "下一条"}</button> <button className="ghost" onClick={story.stop}>停止故事</button></div>
          </div>
        )}
      </div>

      <div className="controls">
        <button onClick={() => {
          if (!player.playing && tick >= run.ticks.length - 1 && !liveTotal) player.setT(0);
          player.setPlaying(!player.playing);
        }}>{player.playing ? "暂停" : "播放"}</button>
        {storyAllowed && <button className={story.on ? "on" : ""} onClick={story.on ? story.stop : story.start}>{story.on ? "停止故事" : "▶ 故事模式"}</button>}
        <label>速度
          <select value={player.speed} onChange={(e) => player.setSpeed(+e.target.value)}>
            <option value={2}>慢</option><option value={4}>正常</option><option value={10}>快</option><option value={25}>很快</option>
          </select>
        </label>
        {picker}
        <Timeline run={run} t={player.t} onSeek={player.setT} total={liveTotal} />
      </div>
      {children}
      <p className="note">故事和真实股价来自新闻报道。模拟股价来自交易者模型，它展示的是人群可能如何反应，而不是精确预测。{run.header.signals_source?.startsWith("llm:")
          ? `每条新闻的情绪数值由大模型（${run.header.signals_source.slice(4)}）根据新闻文本给出，在模拟开始前只生成一次，然后经过校准（见“数据”标签页）。`
          : "每条新闻的情绪数值是手动设定的。"}</p>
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
