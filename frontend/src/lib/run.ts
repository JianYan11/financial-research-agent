// Types and helpers for the tick messages written by backend/sim/run.py.

export type TypeKey =
  | "retail_us" | "retail_foreign" | "options" | "short" | "hedge_fund"
  | "active_fund" | "index_fund" | "market_maker" | "crypto_24h";

export interface NewsEvent {
  id: string; date: string; title: string; text: string;
  status: "confirmed" | "reported" | "alleged" | "what if"; tick: number;
}

/** Closing-price range over many random seeds (from backend seed_range). */
export interface SeedRange { seeds: number[]; gaps: number[]; mean_gap: number; p10: number[]; p50: number[]; p90: number[] }

export interface FactCheck { check: string; real: string; sim: string; ok: boolean }

export interface Header {
  kind: "header";
  ticker: string;
  ticks_per_day: number;
  n_ticks: number;
  days: string[];
  types: { key: TypeKey; name: string; share: number }[];
  agents: { id: number; type: TypeKey; influence: number }[];
  events: NewsEvent[];
  real_prices: { date: string; tick: number; price: number; source: string }[];
  start_price: number;
  /** "hand" (hand-typed numbers) or "llm:<model>" (numbers written by an LLM from the news text). */
  signals_source?: string;
  background: { from: string; to: string; drift_per_day: number; why: string }[];
  config: { n_traders: number; seed: number };
  seed_range?: SeedRange | null;
  checks?: FactCheck[];
  fit?: { rows: { date: string; real: number; sim: number; gap_pct: number }[]; mean_abs_gap_pct: number };
  /** Set for what-if runs: what was changed. */
  whatif?: { id: string; title: string; about: string };
  /** True when the run comes from the live server. */
  live?: boolean;
}

/** One cartoon on one tick: [mood -100..100, stance -1/0/1, heard 0/1, say or null] */
export type AgentState = [number, -1 | 0 | 1, 0 | 1, string | null];

export interface Stats {
  heard_pct: number;
  heard_by_type: Record<TypeKey, number>;
  ticks_since_news: number;
  buyers: number; sellers: number; watchers: number;
  sell_money: number; buy_money: number; // share of all buying power on each side
  by_type: Record<TypeKey, [number, number]>; // [share selling, share buying]
  mood_hist: number[];
  mood_mean: number;
  fear_greed: number;
  short_units: number;
  short_pnl?: number;
}

export interface Tick {
  kind: "tick"; t: number; day: string; price: number; volume: number;
  news: string; news_now: boolean;
  agents: AgentState[];
  stats: Stats;
}

export interface Run { header: Header; ticks: Tick[] }

/** Reads a run file: a JSON array of messages, or one JSON message per line (JSONL). */
export function parseRun(text: string): Run {
  const trimmed = text.trim();
  const msgs: unknown[] = trimmed.startsWith("[")
    ? JSON.parse(trimmed)
    : trimmed.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
  if (!msgs.length) throw new Error("Empty run file");
  const header = msgs[0] as Header;
  if (header.kind !== "header") throw new Error("The first message must be the header");
  return { header, ticks: msgs.slice(1) as Tick[] };
}

/** One entry of runs/index.json: the saved runs the website can show. */
export interface RunInfo { file: string; title: string; about: string; kind: "main" | "llm" | "whatif" }

export async function loadIndex(): Promise<RunInfo[]> {
  try {
    const res = await fetch("runs/index.json");
    return res.ok ? await res.json() : [];
  } catch { return []; }
}

export async function loadRun(url: string): Promise<Run> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
  return parseRun(await res.text());
}

/** Index of the latest news event at or before tick t. */
export function eventIndexAt(events: NewsEvent[], t: number): number {
  let idx = 0;
  events.forEach((e, i) => { if (e.tick <= t) idx = i; });
  return idx;
}

/** Price at a fractional tick, so animation is smooth between ticks. */
export function priceAt(ticks: Tick[], t: number): number {
  const i = Math.max(0, Math.min(ticks.length - 1, Math.floor(t)));
  const j = Math.min(ticks.length - 1, i + 1);
  const k = Math.max(0, Math.min(1, t - i));
  return ticks[i].price + (ticks[j].price - ticks[i].price) * k;
}

/** Small groups so charts never need more than 4 colors. */
export const GROUPS: { name: string; types: TypeKey[] }[] = [
  { name: "Retail", types: ["retail_us", "retail_foreign"] },
  { name: "Fast traders", types: ["options", "crypto_24h"] },
  { name: "Shorts and hedge funds", types: ["short", "hedge_fund"] },
  { name: "Slow funds", types: ["active_fund", "index_fund"] },
];

export const COLORS = {
  sell: "#ec4647",
  buy: "#257de0",
  ink: "#23301f",
  dim: "#5d6b58",
  grid: "#dfe6da",
  series: ["#257de0", "#f47230", "#00b894", "#6a4ce2"],
};
