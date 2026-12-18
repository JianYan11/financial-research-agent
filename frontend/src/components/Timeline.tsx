import { useEffect, useRef } from "react";
import { COLORS, eventIndexAt, type Run } from "../lib/run";

interface Props { run: Run; t: number; onSeek: (t: number) => void; total?: number }

/** Price line with numbered news dots. Click a dot to jump to that news, or anywhere to seek. */
export default function Timeline({ run, t, onSeek, total }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { ticks, header } = run;
  const n = Math.max(2, total ?? ticks.length); // in live mode the run is still growing
  const L = 44, R = 14, T = 12, B = 24;

  useEffect(() => {
    const c = ref.current!;
    const r = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * r)) { c.width = w * r; c.height = h * r; }
    const g = c.getContext("2d")!;
    g.setTransform(r, 0, 0, r, 0, 0);
    g.clearRect(0, 0, w, h);
    const X = (i: number) => L + ((w - L - R) * i) / (n - 1);
    const Y = (p: number) => T + (h - T - B) * (1 - (p - 90) / 170);
    g.font = '12px Nunito, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif';
    g.fillStyle = COLORS.dim; g.strokeStyle = COLORS.grid; g.lineWidth = 1; g.textAlign = "right";
    for (const p of [100, 175, 250]) { g.beginPath(); g.moveTo(L, Y(p)); g.lineTo(w - R, Y(p)); g.stroke(); g.fillText(`$${p}`, L - 6, Y(p) + 4); }
    g.textAlign = "center";
    const days = header.days;
    for (const d of ["2026-10-06", "2026-11-02", "2026-12-01"]) {
      const i = days.indexOf(d);
      if (i >= 0) g.fillText(new Date(d + "T12:00").toLocaleDateString("zh-CN", { month: "short", day: "numeric" }), X(i * header.ticks_per_day), h - 6);
    }
    // full run faint, played part dark (clipped, so a live run above $260 stays inside)
    g.save(); g.beginPath(); g.rect(L, T, w - L - R, h - T - B); g.clip();
    g.strokeStyle = "#c6d3bf"; g.lineWidth = 2; g.beginPath();
    ticks.forEach((m, i) => (i ? g.lineTo(X(i), Y(m.price)) : g.moveTo(X(i), Y(m.price)))); g.stroke();
    g.strokeStyle = COLORS.series[0]; g.lineWidth = 3; g.beginPath();
    for (let i = 0; i <= Math.floor(t); i++) (i ? g.lineTo(X(i), Y(ticks[i].price)) : g.moveTo(X(i), Y(ticks[i].price)));
    g.stroke();
    g.restore();
    // real prices
    for (const rp of header.real_prices) {
      g.fillStyle = COLORS.series[1]; g.beginPath(); g.arc(X(rp.tick), Y(rp.price), 3.5, 0, 7); g.fill();
    }
    // news dots
    const cur = eventIndexAt(header.events, t);
    header.events.forEach((e, i) => {
      if (e.tick > n - 1) return;
      const x = X(e.tick), y = T + 8;
      g.fillStyle = e.status === "what if" ? "#ffcf33" : i === cur ? "#e0313b" : i < cur ? COLORS.ink : "#f3fbef";
      g.strokeStyle = COLORS.ink; g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, i === cur ? 9 : 7.5, 0, 7); g.fill(); g.stroke();
      g.fillStyle = i <= cur && e.status !== "what if" ? "#fff" : COLORS.ink; g.font = "800 10px Nunito, sans-serif"; g.fillText(String(i + 1), x, y + 3.5);
    });
    g.strokeStyle = COLORS.ink; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(t), T + 18); g.lineTo(X(t), h - B); g.stroke();
  }, [t, run, run.ticks.length, n]);

  const click = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const c = ref.current!;
    const x = e.clientX - c.getBoundingClientRect().left, y = e.clientY - c.getBoundingClientRect().top;
    const toTick = (px: number) => ((px - L) / (c.clientWidth - L - R)) * (n - 1);
    if (y < T + 22) {
      let best = 0;
      header.events.forEach((ev, i) => { if (Math.abs(ev.tick - toTick(x)) < Math.abs(header.events[best].tick - toTick(x))) best = i; });
      onSeek(header.events[best].tick);
    } else onSeek(Math.min(ticks.length - 1, toTick(x)));
  };

  return <canvas ref={ref} className="timeline" onClick={click} aria-label="股价时间线。点击带编号的新闻圆点可跳到该新闻。" />;
}
