import { useState } from "react";
import type { WhatIf } from "../lib/live";

const PRESETS: (WhatIf & { label: string })[] = [
  { label: "英伟达拿下大订单", title: "英伟达拿下一笔巨额 AI 芯片新订单", text: "一家云计算巨头签下创纪录的订单。", retail: 0.7, pros: 0.6, value: 0.1 },
  { label: "CEO 洗清嫌疑", title: "调查认定 CEO 无过错", text: "董事会表示没有发现不当行为。", retail: 0.6, pros: 0.5, value: 0.08 },
  { label: "新的芯片出口禁令", title: "政府禁止更多芯片销往中国", text: "一项新规定限制了更多芯片的海外销售。", retail: -0.5, pros: -0.7, value: -0.1 },
  { label: "社交媒体上的谣言", title: "社交媒体疯传谣言", text: "一条未经证实的帖子疯传，专业人士并不相信。", retail: -0.6, pros: 0, value: 0 },
];

/** Live mode only: write your own news and watch the crowd react. */
export default function WhatIfPanel({ onSend, disabled }: { onSend: (w: WhatIf) => void; disabled: boolean }) {
  const [w, setW] = useState<WhatIf>({ ...PRESETS[0] });
  const num = (k: "retail" | "pros" | "value", min: number, max: number, step: number, label: string, hint: string) => (
    <label className="slider">{label}：<b>{k === "value" ? `${w[k] > 0 ? "+" : ""}${Math.round(w[k] * 100)}%` : w[k].toFixed(1)}</b>
      <input type="range" min={min} max={max} step={step} value={w[k]} onChange={(e) => setW({ ...w, [k]: +e.target.value })} />
      <small>{hint}</small>
    </label>
  );
  return (
    <section className="whatif">
      <h3>假如？加入你自己的新闻</h3>
      <p className="hint">选一个想法，或自己写一条。交易者们马上就会开始听到它。</p>
      <div className="presets">
        {PRESETS.map((p) => <button key={p.label} className="ghost" onClick={() => setW({ ...p })}>{p.label}</button>)}
      </div>
      <label className="slider">标题 <input type="text" value={w.title} maxLength={80} onChange={(e) => setW({ ...w, title: e.target.value })} /></label>
      <div className="sliders">
        {num("retail", -1, 1, 0.1, "散户的感受", "-1 = 恐慌，+1 = 非常开心")}
        {num("pros", -1, 1, 0.1, "专业人士的感受", "基金、期权交易者和卖空者")}
        {num("value", -0.3, 0.3, 0.01, "每股价值的变化", "")}
      </div>
      <button disabled={disabled} onClick={() => onSend(w)}>发布新闻</button>
    </section>
  );
}
