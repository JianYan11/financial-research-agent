import { useMemo } from "react";
import Chart from "../../components/Chart";
import { COLORS, GROUPS, eventIndexAt, type Run, type TypeKey } from "../../lib/run";

interface Props { run: Run; t: number; onSeek: (t: number) => void }

const BIN_LABELS = ["-1.0", "-0.8", "-0.6", "-0.4", "-0.2", "0", "+0.2", "+0.4", "+0.6", "+0.8"];
const AXIS = { axisLine: { lineStyle: { color: COLORS.grid } }, axisLabel: { color: COLORS.dim }, splitLine: { lineStyle: { color: COLORS.grid } } };
const TEXT = { fontFamily: "Nunito, sans-serif", color: COLORS.ink };

export default function Stats({ run, t, onSeek }: Props) {
  const tick = Math.max(0, Math.min(run.ticks.length - 1, Math.floor(t)));
  const { header, ticks } = run;
  const cur = ticks[tick];
  const s = cur.stats;
  const ev = header.events[eventIndexAt(header.events, tick)];
  const dayLabel = (i: number) => ticks[i]?.day.slice(5) ?? "";

  // Range of closing prices over many random seeds, spread over the ticks of each day
  const band = useMemo(() => {
    const r = header.seed_range;
    if (!r) return null;
    const tpd = header.ticks_per_day;
    const at = (arr: number[], i: number) => {
      const x = (i + 1) / tpd - 1, d0 = Math.max(0, Math.floor(x)), d1 = Math.min(arr.length - 1, d0 + 1);
      const k = Math.max(0, Math.min(1, x - d0));
      return Math.round((arr[d0] + (arr[d1] - arr[d0]) * k) * 100) / 100;
    };
    const lo = ticks.map((_, i) => at(r.p10, i));
    return { lo, width: ticks.map((_, i) => Math.round((at(r.p90, i) - lo[i]) * 100) / 100), n: r.seeds.length };
  }, [run]);

  // 1. Price: simulated vs real
  const priceOpt = useMemo(() => ({
    textStyle: TEXT, animation: false,
    grid: { left: 50, right: 90, top: 30, bottom: 30 },
    legend: { top: 0, data: ["Simulated price", "Real closing price", ...(band ? [`Range over ${band.n} random runs`] : [])], textStyle: TEXT },
    tooltip: { trigger: "axis", valueFormatter: (v: number) => (v == null ? "-" : `$${v.toFixed(2)}`) },
    xAxis: { type: "category", data: ticks.map((_, i) => i), ...AXIS, axisLabel: { color: COLORS.dim, formatter: (v: string) => dayLabel(+v), interval: header.ticks_per_day * 10 - 1 } },
    yAxis: { type: "value", min: 90, max: 260, ...AXIS, axisLabel: { color: COLORS.dim, formatter: "${value}" } },
    series: [
      ...(band ? [
        { name: "band-lo", type: "line", data: band.lo, stack: "band", showSymbol: false, lineStyle: { opacity: 0 }, silent: true, tooltip: { show: false } },
        { name: `Range over ${band.n} random runs`, type: "line", data: band.width, stack: "band", showSymbol: false, lineStyle: { opacity: 0 }, areaStyle: { color: "#257de0", opacity: 0.13 }, itemStyle: { color: "#9cc4ef" }, silent: true, tooltip: { show: false } },
      ] : []),
      { name: "Future (not played yet)", type: "line", data: ticks.map((m) => m.price), showSymbol: false, lineStyle: { width: 2, color: COLORS.grid }, silent: true, tooltip: { show: false } },
      {
        name: "Simulated price", type: "line", data: ticks.map((m, i) => (i <= tick ? m.price : null)), showSymbol: false,
        lineStyle: { width: 2, color: COLORS.series[0] }, itemStyle: { color: COLORS.series[0] },
        endLabel: { show: true, formatter: "Simulated", color: COLORS.ink },
        markLine: {
          symbol: "none", silent: false, label: { formatter: "{b}", color: COLORS.dim, fontSize: 11 },
          data: [
            ...header.events.slice(1).map((e, i) => ({ name: String(i + 2), xAxis: e.tick, lineStyle: { color: COLORS.dim, type: "dashed", width: 1 } })),
            { name: "now", xAxis: tick, lineStyle: { color: COLORS.ink, width: 2, type: "solid" }, label: { show: false } },
          ],
        },
      },
      {
        name: "Real closing price", type: "scatter", symbolSize: 9,
        data: ticks.map((_, i) => header.real_prices.find((r) => r.tick === i)?.price ?? null),
        itemStyle: { color: COLORS.series[1], borderColor: "#fff", borderWidth: 2 },
      },
    ],
  }), [tick, run]);

  // 2. Mood over time (heatmap) and right now (bars)
  const moodOpt = useMemo(() => {
    const step = 2;
    const data: [number, number, number][] = [];
    for (let i = 0; i <= tick; i += step) ticks[i].stats.mood_hist.forEach((v, b) => data.push([i / step, b, Math.round(v * 1000) / 10]));
    return {
      textStyle: TEXT, animation: false,
      grid: { left: 70, right: 20, top: 10, bottom: 40 },
      tooltip: { formatter: (p: { value: [number, number, number] }) => `${dayLabel(p.value[0] * step)}<br/>Mood ${BIN_LABELS[p.value[1]]}: ${p.value[2]}% of traders` },
      xAxis: { type: "category", data: Array.from({ length: Math.ceil(ticks.length / step) }, (_, i) => i), ...AXIS, axisLabel: { color: COLORS.dim, formatter: (v: string) => dayLabel(+v * step), interval: 49 }, splitArea: { show: false } },
      yAxis: { type: "category", data: ["panic", "", "", "", "", "calm", "", "", "", "very happy"], ...AXIS },
      visualMap: { show: false, min: 0, max: 40, inRange: { color: ["#f3fbef", "#cce3fd", "#84b9f3", "#257de0", "#0e3d7e"] } },
      series: [{ type: "heatmap", data, progressive: 0 }],
    };
  }, [tick, run]);

  const histOpt = useMemo(() => ({
    textStyle: TEXT, animation: false,
    grid: { left: 40, right: 10, top: 10, bottom: 40 },
    tooltip: { trigger: "item", formatter: (p: { name: string; value: number }) => `Mood ${p.name}: ${p.value}% of traders` },
    xAxis: { type: "category", data: BIN_LABELS, ...AXIS, axisLabel: { color: COLORS.dim, interval: 0, fontSize: 10 } },
    yAxis: { type: "value", ...AXIS, axisLabel: { color: COLORS.dim, formatter: "{value}%" } },
    series: [{
      type: "bar", barCategoryGap: "8%",
      data: s.mood_hist.map((v, b) => ({ value: Math.round(v * 1000) / 10, itemStyle: { color: b < 4 ? COLORS.sell : b > 5 ? COLORS.buy : "#b9b9b9", borderRadius: [4, 4, 0, 0] } })),
    }],
  }), [tick, run]);

  // 3. How fast the latest news spreads, by group
  const spreadOpt = useMemo(() => {
    const from = ev.tick;
    const xs = Array.from({ length: Math.min(30, ticks.length - from) }, (_, i) => i);
    const hours = (i: number) => `${(i * 0.65).toFixed(1)} h`;
    const groupHeard = (m: (typeof ticks)[number], types: TypeKey[]) => {
      const w = types.map((k) => header.types.find((x) => x.key === k)!.share);
      const sum = w.reduce((a, b) => a + b, 0);
      return Math.round((100 * types.reduce((acc, k, j) => acc + m.stats.heard_by_type[k] * w[j], 0)) / sum);
    };
    return {
      textStyle: TEXT, animation: false,
      grid: { left: 44, right: 20, top: 34, bottom: 34 },
      legend: { top: 0, textStyle: TEXT },
      tooltip: { trigger: "axis", valueFormatter: (v: number) => (v == null ? "-" : `${v}% heard`) },
      xAxis: { type: "category", data: xs, name: "trading hours after the news", nameLocation: "middle", nameGap: 22, ...AXIS, axisLabel: { color: COLORS.dim, formatter: (v: string) => hours(+v), interval: 4 } },
      yAxis: { type: "value", min: 0, max: 100, ...AXIS, axisLabel: { color: COLORS.dim, formatter: "{value}%" } },
      series: GROUPS.map((g, gi) => ({
        name: g.name, type: "line", showSymbol: false,
        data: xs.map((i) => (from + i <= tick ? groupHeard(ticks[from + i], g.types) : null)),
        lineStyle: { width: 2, color: COLORS.series[gi] }, itemStyle: { color: COLORS.series[gi] },
      })),
    };
  }, [tick, run]);

  // 4. Who is selling and who is buying right now
  const flowOpt = useMemo(() => {
    const types = [...header.types].reverse();
    return {
      textStyle: TEXT, animation: false,
      grid: { left: 150, right: 30, top: 24, bottom: 24 },
      legend: { top: 0, data: ["Selling", "Buying"], textStyle: TEXT },
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, valueFormatter: (v: number) => `${Math.abs(v)}%` },
      xAxis: { type: "value", min: -100, max: 100, ...AXIS, axisLabel: { color: COLORS.dim, formatter: (v: number) => `${Math.abs(v)}%` } },
      yAxis: { type: "category", data: types.map((x) => x.name), ...AXIS, axisTick: { show: false } },
      series: [
        { name: "Selling", type: "bar", stack: "x", barWidth: 12, data: types.map((x) => -Math.round(s.by_type[x.key][0] * 100)), itemStyle: { color: COLORS.sell, borderRadius: [4, 0, 0, 4] } },
        { name: "Buying", type: "bar", stack: "x", barWidth: 12, data: types.map((x) => Math.round(s.by_type[x.key][1] * 100)), itemStyle: { color: COLORS.buy, borderRadius: [0, 4, 4, 0] } },
      ],
    };
  }, [tick, run]);

  const change = (cur.price / header.start_price - 1) * 100;
  const fg = s.fear_greed;
  const fgWord = fg < 25 ? "extreme fear" : fg < 45 ? "fear" : fg <= 55 ? "neutral" : fg <= 75 ? "greed" : "extreme greed";

  return (
    <div className="stats">
      <div className="tiles">
        <Tile label="Price" value={`$${cur.price.toFixed(2)}`} sub={`${change >= 0 ? "+" : ""}${change.toFixed(1)}% since Oct 6`} />
        <Tile label="Heard the latest news" value={`${Math.round(s.heard_pct * 100)}%`} sub={ev.title} />
        <Tile label="Want to sell" value={s.sellers.toLocaleString()} sub={`people, ${Math.round(s.sell_money * 100)}% of all money`} />
        <Tile label="Want to buy" value={s.buyers.toLocaleString()} sub={`people, ${Math.round(s.buy_money * 100)}% of all money`} />
        <Tile label="Fear and greed" value={String(fg)} sub={`0 = fear, 100 = greed: ${fgWord}`} />
      </div>
      <section>
        <h3>Price: simulated vs real</h3>
        <p className="hint">Dashed lines are news (numbers match the timeline). Click anywhere on the chart to jump there.</p>
        <Chart option={priceOpt} height={260} label="Simulated and real Nvidia price over time" onClick={(p) => p.componentType === "series" && onSeek(p.dataIndex)} />
      </section>
      <div className="two">
        <section>
          <h3>Mood of the crowd over time</h3>
          <p className="hint">Darker = more traders feel this way.</p>
          <Chart option={moodOpt} height={230} label="Heatmap of trader mood over time" />
        </section>
        <section>
          <h3>Mood right now</h3>
          <p className="hint">Red = expects a fall, blue = expects a rise.</p>
          <Chart option={histOpt} height={230} label="Bar chart of current trader mood" />
        </section>
      </div>
      <div className="two">
        <section>
          <h3>How fast the news spreads</h3>
          <p className="hint">Latest news: {ev.title}. Fast traders hear first, retail later through friends.</p>
          <Chart option={spreadOpt} height={240} label="Share of each trader group who heard the latest news" />
        </section>
        <section>
          <h3>Who wants to sell and who wants to buy</h3>
          <p className="hint">Share of each trader type, right now.</p>
          <Chart option={flowOpt} height={240} label="Selling and buying share by trader type" />
        </section>
      </div>
      <div className="two">
        <section>
          <h3>How close to the real price?</h3>
          <p className="hint">Gap between the simulated and the real closing price, on days with a known real price.</p>
          {header.fit && (
            <table className="fit">
              <thead><tr><th>Day</th><th>Real</th><th>Simulated</th><th>Gap</th></tr></thead>
              <tbody>
                {header.fit.rows.map((r) => <tr key={r.date}><td>{r.date.slice(5)}</td><td>${r.real.toFixed(2)}</td><td>${r.sim.toFixed(2)}</td><td>{r.gap_pct > 0 ? "+" : ""}{r.gap_pct}%</td></tr>)}
              </tbody>
            </table>
          )}
          <p className="band-note">
            {header.fit && <>Average gap of this run: <b>{header.fit.mean_abs_gap_pct}%</b>. </>}
            {header.seed_range && <>Over {header.seed_range.seeds.length} runs with different random seeds: <b>{header.seed_range.mean_gap}%</b> on average (from {Math.min(...header.seed_range.gaps).toFixed(1)}% to {Math.max(...header.seed_range.gaps).toFixed(1)}%). This run is a typical one, not the best one.</>}
          </p>
        </section>
        <section>
          <h3>Fact check</h3>
          <p className="hint">Things we know really happened. Does the simulated crowd do them too?</p>
          {header.checks ? (
            <table className="checks">
              <thead><tr><th>What happened</th><th>Real</th><th>Sim</th><th></th></tr></thead>
              <tbody>
                {header.checks.map((c) => <tr key={c.check}><td>{c.check}</td><td>{c.real}</td><td>{c.sim}</td><td className={c.ok ? "ok" : "no"}>{c.ok ? "✓ yes" : "✗ no"}</td></tr>)}
              </tbody>
            </table>
          ) : <p className="hint">Not available for this run.</p>}
        </section>
      </div>
      <details className="table">
        <summary>Show the numbers as a table</summary>
        <table>
          <thead><tr><th>Trader type</th><th>Selling</th><th>Buying</th><th>Heard news</th></tr></thead>
          <tbody>
            {header.types.map((x) => (
              <tr key={x.key}><td>{x.name}</td><td>{Math.round(s.by_type[x.key][0] * 100)}%</td><td>{Math.round(s.by_type[x.key][1] * 100)}%</td><td>{Math.round(s.heard_by_type[x.key] * 100)}%</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return <div className="tile"><span>{label}</span><b>{value}</b><small>{sub}</small></div>;
}
