import { useState } from "react";
import type { WhatIf } from "../lib/live";

const PRESETS: (WhatIf & { label: string })[] = [
  { label: "Nvidia wins a huge order", title: "Nvidia wins a huge new AI chip order", text: "A giant cloud company signs a record order.", retail: 0.7, pros: 0.6, value: 0.1 },
  { label: "The CEO is cleared", title: "Investigation clears the CEO", text: "The board says it found no wrongdoing.", retail: 0.6, pros: 0.5, value: 0.08 },
  { label: "New chip export ban", title: "Government bans more chip sales to China", text: "A new rule blocks more chip sales abroad.", retail: -0.5, pros: -0.7, value: -0.1 },
  { label: "Rumor only on social media", title: "Wild rumor on social media", text: "An unproven post goes viral. Pros do not believe it.", retail: -0.6, pros: 0, value: 0 },
];

/** Live mode only: write your own news and watch the crowd react. */
export default function WhatIfPanel({ onSend, disabled }: { onSend: (w: WhatIf) => void; disabled: boolean }) {
  const [w, setW] = useState<WhatIf>({ ...PRESETS[0] });
  const num = (k: "retail" | "pros" | "value", min: number, max: number, step: number, label: string, hint: string) => (
    <label className="slider">{label}: <b>{k === "value" ? `${w[k] > 0 ? "+" : ""}${Math.round(w[k] * 100)}%` : w[k].toFixed(1)}</b>
      <input type="range" min={min} max={max} step={step} value={w[k]} onChange={(e) => setW({ ...w, [k]: +e.target.value })} />
      <small>{hint}</small>
    </label>
  );
  return (
    <section className="whatif">
      <h3>What if? Add your own news</h3>
      <p className="hint">Pick an idea or write your own. The traders start to hear it right now.</p>
      <div className="presets">
        {PRESETS.map((p) => <button key={p.label} className="ghost" onClick={() => setW({ ...p })}>{p.label}</button>)}
      </div>
      <label className="slider">Headline <input type="text" value={w.title} maxLength={80} onChange={(e) => setW({ ...w, title: e.target.value })} /></label>
      <div className="sliders">
        {num("retail", -1, 1, 0.1, "Small investors feel", "-1 = panic, +1 = very happy")}
        {num("pros", -1, 1, 0.1, "Professionals feel", "funds, options and short sellers")}
        {num("value", -0.3, 0.3, 0.01, "Change in what a share is worth", "")}
      </div>
      <button disabled={disabled} onClick={() => onSend(w)}>Send the news</button>
    </section>
  );
}
