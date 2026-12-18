import { useMemo } from "react";
import Chart from "../../components/Chart";
import { COLORS, GROUPS, eventIndexAt, type Run, type TypeKey } from "../../lib/run";

interface Props { run: Run; t: number; onSeek: (t: number) => void }

const BIN_LABELS = ["-1.0", "-0.8", "-0.6", "-0.4", "-0.2", "0", "+0.2", "+0.4", "+0.6", "+0.8"];
const AXIS = { axisLine: { lineStyle: { color: COLORS.grid } }, axisLabel: { color: COLORS.dim }, splitLine: { lineStyle: { color: COLORS.grid } } };
const TEXT = { fontFamily: 'Nunito, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif', color: COLORS.ink };

export default function Stats({ run, t, onSeek }: Props) {
  const tick = Math.max(0, Math.min(run.ticks.length - 1, Math.floor(t)));
  const { header, ticks } = run;
  const cur = ticks[tick];
  const s = cur.stats;
  const ev = header.events[eventIndexAt(header.events, tick)];
  const dayLabel = (i: number) => { const d = ticks[i]?.day; return d ? `${+d.slice(5, 7)}月${+d.slice(8)}日` : ""; };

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
    legend: { top: 0, data: ["模拟股价", "真实收盘价", ...(band ? [`${band.n} 次随机模拟的范围`] : [])], textStyle: TEXT },
    tooltip: {
      trigger: "axis",
      // The date, then the simulated price (also ahead of the play head), the real close on days
      // that have one, and the range over many seeds
      formatter: (ps: { dataIndex: number }[]) => {
        const i = ps[0]?.dataIndex ?? 0;
        const m = ticks[i];
        if (!m) return "";
        const dot = (c: string) => `<span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${c};margin-right:6px"></span>`;
        const step = (i % header.ticks_per_day) + 1;
        const lines = [`<b>${dayLabel(i)}</b>（当天第 ${step}/${header.ticks_per_day} 段）`,
          `${dot(COLORS.series[0])}模拟股价：<b>$${m.price.toFixed(2)}</b>${i > tick ? "（尚未播放）" : ""}`];
        const real = header.real_prices.find((r) => r.date === m.day);
        lines.push(real ? `${dot(COLORS.series[1])}当天真实收盘价：<b>$${real.price.toFixed(2)}</b>` : `${dot(COLORS.grid)}当天没有已知的真实收盘价`);
        if (band) lines.push(`${dot("#9cc4ef")}${band.n} 次随机模拟：$${band.lo[i].toFixed(2)} – $${(band.lo[i] + band.width[i]).toFixed(2)}`);
        return lines.join("<br/>");
      },
    },
    xAxis: { type: "category", data: ticks.map((_, i) => i), ...AXIS, axisLabel: { color: COLORS.dim, formatter: (v: string) => dayLabel(+v), interval: header.ticks_per_day * 10 - 1 } },
    yAxis: { type: "value", min: 90, max: 260, ...AXIS, axisLabel: { color: COLORS.dim, formatter: "${value}" } },
    series: [
      ...(band ? [
        { name: "band-lo", type: "line", data: band.lo, stack: "band", showSymbol: false, lineStyle: { opacity: 0 }, silent: true, tooltip: { show: false } },
        { name: `${band.n} 次随机模拟的范围`, type: "line", data: band.width, stack: "band", showSymbol: false, lineStyle: { opacity: 0 }, areaStyle: { color: "#257de0", opacity: 0.13 }, itemStyle: { color: "#9cc4ef" }, silent: true, tooltip: { show: false } },
      ] : []),
      { name: "未来（尚未播放）", type: "line", data: ticks.map((m) => m.price), showSymbol: false, lineStyle: { width: 2, color: COLORS.grid }, silent: true, tooltip: { show: false } },
      {
        name: "模拟股价", type: "line", data: ticks.map((m, i) => (i <= tick ? m.price : null)), showSymbol: false,
        lineStyle: { width: 2, color: COLORS.series[0] }, itemStyle: { color: COLORS.series[0] },
        endLabel: { show: true, formatter: "模拟", color: COLORS.ink },
        markLine: {
          symbol: "none", silent: false, label: { formatter: "{b}", color: COLORS.dim, fontSize: 11 },
          data: [
            ...header.events.slice(1).map((e, i) => ({ name: String(i + 2), xAxis: e.tick, lineStyle: { color: COLORS.dim, type: "dashed", width: 1 } })),
            { name: "now", xAxis: tick, lineStyle: { color: COLORS.ink, width: 2, type: "solid" }, label: { show: false } },
          ],
        },
      },
      {
        name: "真实收盘价", type: "scatter", symbolSize: 9,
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
      tooltip: { formatter: (p: { value: [number, number, number] }) => `${dayLabel(p.value[0] * step)}<br/>情绪 ${BIN_LABELS[p.value[1]]}：${p.value[2]}% 的交易者` },
      xAxis: { type: "category", data: Array.from({ length: Math.ceil(ticks.length / step) }, (_, i) => i), ...AXIS, axisLabel: { color: COLORS.dim, formatter: (v: string) => dayLabel(+v * step), interval: 49 }, splitArea: { show: false } },
      yAxis: { type: "category", data: ["恐慌", "", "", "", "", "平静", "", "", "", "非常开心"], ...AXIS },
      visualMap: { show: false, min: 0, max: 40, inRange: { color: ["#f3fbef", "#cce3fd", "#84b9f3", "#257de0", "#0e3d7e"] } },
      series: [{ type: "heatmap", data, progressive: 0 }],
    };
  }, [tick, run]);

  const histOpt = useMemo(() => ({
    textStyle: TEXT, animation: false,
    grid: { left: 40, right: 10, top: 10, bottom: 40 },
    tooltip: { trigger: "item", formatter: (p: { name: string; value: number }) => `情绪 ${p.name}：${p.value}% 的交易者` },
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
    const hours = (i: number) => `${(i * 0.65).toFixed(1)} 小时`;
    const groupHeard = (m: (typeof ticks)[number], types: TypeKey[]) => {
      const w = types.map((k) => header.types.find((x) => x.key === k)!.share);
      const sum = w.reduce((a, b) => a + b, 0);
      return Math.round((100 * types.reduce((acc, k, j) => acc + m.stats.heard_by_type[k] * w[j], 0)) / sum);
    };
    return {
      textStyle: TEXT, animation: false,
      grid: { left: 44, right: 20, top: 34, bottom: 34 },
      legend: { top: 0, textStyle: TEXT },
      tooltip: { trigger: "axis", valueFormatter: (v: number) => (v == null ? "-" : `${v}% 已听到`) },
      xAxis: { type: "category", data: xs.map(hours), name: "新闻发布后的交易小时数", nameLocation: "middle", nameGap: 22, ...AXIS, axisLabel: { color: COLORS.dim, interval: 4 } },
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
      legend: { top: 0, data: ["卖出", "买入"], textStyle: TEXT },
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, valueFormatter: (v: number) => `${Math.abs(v)}%` },
      xAxis: { type: "value", min: -100, max: 100, ...AXIS, axisLabel: { color: COLORS.dim, formatter: (v: number) => `${Math.abs(v)}%` } },
      yAxis: { type: "category", data: types.map((x) => x.name), ...AXIS, axisTick: { show: false } },
      series: [
        { name: "卖出", type: "bar", stack: "x", barWidth: 12, data: types.map((x) => -Math.round(s.by_type[x.key][0] * 100)), itemStyle: { color: COLORS.sell, borderRadius: [4, 0, 0, 4] } },
        { name: "买入", type: "bar", stack: "x", barWidth: 12, data: types.map((x) => Math.round(s.by_type[x.key][1] * 100)), itemStyle: { color: COLORS.buy, borderRadius: [0, 4, 4, 0] } },
      ],
    };
  }, [tick, run]);

  const change = (cur.price / header.start_price - 1) * 100;
  const fg = s.fear_greed;
  const fgWord = fg < 25 ? "极度恐惧" : fg < 45 ? "恐惧" : fg <= 55 ? "中性" : fg <= 75 ? "贪婪" : "极度贪婪";

  return (
    <div className="stats">
      <div className="tiles">
        <Tile label="股价" value={`$${cur.price.toFixed(2)}`} sub={`自 10 月 6 日 ${change >= 0 ? "+" : ""}${change.toFixed(1)}%`} />
        <Tile label="听到最新消息" value={`${Math.round(s.heard_pct * 100)}%`} sub={ev.title} />
        <Tile label="想卖出" value={s.sellers.toLocaleString("zh-CN")} sub={`人，占全部资金的 ${Math.round(s.sell_money * 100)}%`} />
        <Tile label="想买入" value={s.buyers.toLocaleString("zh-CN")} sub={`人，占全部资金的 ${Math.round(s.buy_money * 100)}%`} />
        <Tile label="恐惧与贪婪" value={String(fg)} sub={`${fgWord}（0 = 恐惧，100 = 贪婪）`} />
      </div>
      <section>
        <h3>股价：模拟 vs 真实</h3>
        <p className="hint">虚线代表新闻（编号与时间线一致）。点击图表任意位置可跳转到该时刻。</p>
        <Chart option={priceOpt} height={260} label="英伟达模拟股价与真实股价随时间的变化" onClick={(p) => p.componentType === "series" && onSeek(p.dataIndex)} />
      </section>
      <div className="two">
        <section>
          <h3>人群情绪随时间的变化</h3>
          <p className="hint">颜色越深 = 有这种感受的交易者越多。</p>
          <Chart option={moodOpt} height={230} label="交易者情绪随时间变化的热力图" />
        </section>
        <section>
          <h3>当前情绪</h3>
          <p className="hint">红色 = 预期下跌，蓝色 = 预期上涨。</p>
          <Chart option={histOpt} height={230} label="当前交易者情绪柱状图" />
        </section>
      </div>
      <div className="two">
        <section>
          <h3>新闻传播有多快</h3>
          <p className="hint">最新消息：{ev.title}。快速交易者最先听到，散户稍后通过朋友得知。</p>
          <Chart option={spreadOpt} height={240} label="各交易者群体中已听到最新消息的比例" />
        </section>
        <section>
          <h3>谁想卖出，谁想买入</h3>
          <p className="hint">当前各类交易者中的比例。</p>
          <Chart option={flowOpt} height={240} label="各类交易者的卖出和买入比例" />
        </section>
      </div>
      <div className="two">
        <section>
          <h3>离真实股价有多近？</h3>
          <p className="hint">在有已知真实股价的日子里，模拟收盘价与真实收盘价之间的差距。</p>
          {header.fit && (
            <table className="fit">
              <thead><tr><th>日期</th><th>真实</th><th>模拟</th><th>差距</th></tr></thead>
              <tbody>
                {header.fit.rows.map((r) => <tr key={r.date}><td>{+r.date.slice(5, 7)}月{+r.date.slice(8)}日</td><td>${r.real.toFixed(2)}</td><td>${r.sim.toFixed(2)}</td><td>{r.gap_pct > 0 ? "+" : ""}{r.gap_pct}%</td></tr>)}
              </tbody>
            </table>
          )}
          <p className="band-note">
            {header.fit && <>本次模拟的平均差距：<b>{header.fit.mean_abs_gap_pct}%</b>。</>}
            {header.seed_range && <>在 {header.seed_range.seeds.length} 次使用不同随机种子的模拟中：平均 <b>{header.seed_range.mean_gap}%</b>（从 {Math.min(...header.seed_range.gaps).toFixed(1)}% 到 {Math.max(...header.seed_range.gaps).toFixed(1)}%）。本次是一次典型的模拟，不是最好的一次。</>}
          </p>
        </section>
        <section>
          <h3>事实核对</h3>
          <p className="hint">这些是我们知道真实发生过的事。模拟人群也这样做了吗？</p>
          {header.checks ? (
            <table className="checks">
              <thead><tr><th>发生了什么</th><th>真实</th><th>模拟</th><th></th></tr></thead>
              <tbody>
                {header.checks.map((c) => <tr key={c.check}><td>{c.check}</td><td>{c.real}</td><td>{c.sim}</td><td className={c.ok ? "ok" : "no"}>{c.ok ? "✓ 是" : "✗ 否"}</td></tr>)}
              </tbody>
            </table>
          ) : <p className="hint">本次模拟没有这项数据。</p>}
        </section>
      </div>
      <details className="table">
        <summary>以表格显示数据</summary>
        <table>
          <thead><tr><th>交易者类型</th><th>卖出</th><th>买入</th><th>已听到消息</th></tr></thead>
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
