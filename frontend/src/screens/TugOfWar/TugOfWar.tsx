import { useEffect, useRef, useState } from "react";
import { Application, Container, Graphics, Rectangle, Text } from "pixi.js";
import { COLORS, priceAt, type Run, type TypeKey } from "../../lib/run";
import { drawCartoon, makeCartoon, type Cartoon } from "./characters";

interface Props { run: Run; t: number }

const MAX_BUBBLES = 14;
const PRICE_MIN = 90, PRICE_MAX = 260;

interface Sprite { root: Container; body: Graphics; bubble: Container; bubbleBg: Graphics; bubbleText: Text; bang: Text }

/** Seeded random numbers, so every visit gives the same faces and shirts. */
function mulberry(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export default function TugOfWar({ run, t }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const tRef = useRef(t);
  tRef.current = t;
  const [selected, setSelected] = useState<number | null>(null);
  const selRef = useRef<number | null>(null);
  selRef.current = selected;
  const cartoonsRef = useRef<Cartoon[]>([]);

  useEffect(() => {
    const el = host.current!;
    const app = new Application();
    let alive = true;
    let started = false;
    const rand = mulberry(42);
    const cartoons = run.header.agents.map((a) => makeCartoon(a.type, rand));
    cartoonsRef.current = cartoons;
    let lastTick = -1;
    let frame = 0;
    let knot: number | null = null;

    (async () => {
      await app.init({
        resizeTo: el, antialias: true, background: 0x9fd98a,
        resolution: Math.min(2, window.devicePixelRatio || 1), autoDensity: true,
      });
      if (!alive) { app.destroy(true); return; }
      started = true;
      el.appendChild(app.canvas);

      const bg = new Graphics();
      const axisLabels = new Container();
      const rope = new Graphics();
      const flag = new Graphics();
      const priceText = new Text({ text: "", style: { fontFamily: "Fredoka", fontSize: 16, fontWeight: "700", fill: COLORS.ink } });
      priceText.anchor.set(0.5, 1);
      const watchLabel = new Text({ text: "Watching (not trading)", style: { fontFamily: "Nunito", fontSize: 13, fontWeight: "700", fill: COLORS.dim } });
      watchLabel.anchor.set(0.5, 0);
      const people = new Container();
      people.sortableChildren = true;
      const bubbles = new Container();
      app.stage.addChild(bg, axisLabels, watchLabel, rope, people, bubbles, flag, priceText);

      const sprites: Sprite[] = cartoons.map((_, i) => {
        const root = new Container();
        const body = new Graphics();
        const bang = new Text({ text: "!", style: { fontFamily: "Fredoka", fontSize: 18, fontWeight: "700", fill: 0xffcf33, stroke: { color: COLORS.ink, width: 3 } } });
        bang.anchor.set(0.5, 1);
        root.addChild(body, bang);
        root.eventMode = "static";
        root.cursor = "pointer";
        root.on("pointertap", () => setSelected((cur) => (cur === i ? null : i)));
        people.addChild(root);
        const bubble = new Container();
        const bubbleBg = new Graphics();
        const bubbleText = new Text({ text: "", style: { fontFamily: "Nunito", fontSize: 12, fontWeight: "800", fill: COLORS.ink } });
        bubbleText.anchor.set(0.5, 0.5);
        bubble.addChild(bubbleBg, bubbleText);
        bubbles.addChild(bubble);
        return { root, body, bubble, bubbleBg, bubbleText, bang };
      });

      let drawnW = 0, drawnH = 0;
      const drawBackground = (W: number, H: number) => {
        bg.clear();
        bg.rect(0, 0, W, H).fill(0x9fd98a);
        for (let x = 0; x < W; x += 80) bg.rect(x, 0, 40, H).fill(0x8fcf78);
        bg.rect(0, 0, W, H * 0.27).fill(0xc9e9b8);
        for (let r = 0; r < 3; r++) bg.rect(0, H * (0.06 + r * 0.07), W, 4).fill(0xb5dca1);
        for (let y = H * 0.3; y < H; y += 20) bg.moveTo(W / 2, y).lineTo(W / 2, y + 10);
        bg.stroke({ width: 3, color: 0xffffff, alpha: 0.6 });
        axisLabels.removeChildren().forEach((c) => c.destroy());
        for (let v = 100; v <= 250; v += 25) {
          const x = priceX(v, W);
          bg.rect(x - 1, H * 0.9, 2, 10).fill(COLORS.ink);
          const label = new Text({ text: `$${v}`, style: { fontFamily: "Nunito", fontSize: 13, fontWeight: "700", fill: COLORS.ink } });
          label.anchor.set(0.5, 0);
          label.position.set(x, H * 0.9 + 12);
          axisLabels.addChild(label);
        }
        watchLabel.position.set(W / 2, 6);
        drawnW = W; drawnH = H;
      };

      app.ticker.add(() => {
        frame++;
        const W = app.screen.width, H = app.screen.height;
        if (W !== drawnW || H !== drawnH) drawBackground(W, H);
        const tt = tRef.current;
        const tick = Math.max(0, Math.min(run.ticks.length - 1, Math.floor(tt)));

        // New tick data -> update each cartoon's goal
        if (tick !== lastTick) {
          const jump = Math.abs(tick - lastTick) > 3;
          const prev = run.ticks[Math.max(0, tick - 1)];
          const cur = run.ticks[tick];
          let shown = cartoons.filter((c) => c.sayT > 0).length;
          cur.agents.forEach(([mood, stance, heard, say], i) => {
            const c = cartoons[i];
            c.faceT = mood / 100;
            if (jump) { c.face = c.faceT; c.x = null; c.sayT = 0; c.bang = 0; }
            c.act = stance;
            if (!jump && heard && !prev.agents[i][2]) c.bang = 24;
            if (say && !jump && shown < MAX_BUBBLES) { c.say = say; c.sayT = 150; shown++; }
          });
          if (jump) knot = null;
          lastTick = tick;
        }

        const p = priceAt(run.ticks, tt);
        const target = priceX(p, W);
        knot = knot === null ? target : knot + (target - knot) * 0.08;
        const pullGap = target - knot;
        const s0 = Math.max(4, Math.min(W, H) / 90);
        const ry = H * 0.64;

        const sellers: number[] = [], buyers: number[] = [], watchers: number[] = [];
        cartoons.forEach((c, i) => (c.act < 0 ? sellers : c.act > 0 ? buyers : watchers).push(i));
        // The losing side sometimes falls over
        const trip = (ids: number[]) => ids.forEach((i) => { if (!cartoons[i].moving && Math.random() < 0.004) cartoons[i].fall = 50; });
        if (pullGap < -15) trip(buyers);
        if (pullGap > 15) trip(sellers);

        // The rope always has the same length. Each team fits its people onto its half:
        // with more people, the team stands in more rows instead of making the rope longer.
        const half = ropeHalf(W);
        const lineUp = (ids: number[], side: -1 | 1) => {
          const room = half - s0 * 4;
          const colsFit = Math.max(1, Math.floor(room / (s0 * 1.2)) + 1);
          const rows = Math.max(6, Math.ceil(ids.length / colsFit));
          const cols = Math.ceil(ids.length / rows) || 1;
          const gap = cols > 1 ? Math.min(s0 * 2.4, room / (cols - 1)) : 0;
          const rowGap = Math.min(s0 * 1.5, (s0 * 12) / rows);
          ids.forEach((id, k) => {
            const col = Math.floor(k / rows), row = k % rows;
            moveTo(cartoons[id], knot! + side * (s0 * 4 + col * gap), ry + (row - (rows - 1) / 2) * rowGap, 4);
          });
        };
        lineUp(sellers, -1);
        lineUp(buyers, 1);
        watchers.forEach((id, k) => {
          const per = Math.max(1, Math.ceil(watchers.length / 3));
          const row = Math.floor(k / per), col = k % per;
          moveTo(cartoons[id], W * (0.03 + (col + 0.5) / per * 0.94) + (row % 2) * 6, H * (0.1 + row * 0.07) + s0 * 3, 3);
        });

        // Rope and flag
        rope.clear();
        rope.moveTo(knot! - half - s0, ry - s0 * 2.5).lineTo(knot! + half + s0, ry - s0 * 2.5)
          .stroke({ width: s0 * 0.7, color: 0xa0703c, cap: "round" });
        // The flag on the rope is the price. It is drawn above the crowd so it is always visible.
        const top = ry - s0 * 14;
        flag.clear();
        flag.moveTo(knot!, ry - s0 * 2.5).lineTo(knot!, top).stroke({ width: 3, color: COLORS.ink });
        flag.poly([knot!, top, knot! + s0 * 4, top + s0 * 1.3, knot!, top + s0 * 2.6]).fill(0xe0313b).stroke({ width: 1.5, color: COLORS.ink });
        flag.roundRect(knot! - 40, top - 30, 80, 24, 12).fill(0xffffff).stroke({ width: 2, color: COLORS.ink });
        priceText.text = `$${p.toFixed(2)}`;
        priceText.position.set(knot!, top - 7);

        // Draw people
        let bubbleCount = 0;
        cartoons.forEach((c, i) => {
          const sp = sprites[i];
          c.face += (c.faceT - c.face) * 0.05;
          if (c.sayT > 0) c.sayT--;
          if (c.bang > 0) c.bang--;
          if (c.fall > 0) c.fall--;
          const pulling = c.act !== 0 && !c.moving;
          if (c.act !== 0) c.dir = c.act < 0 ? 1 : -1;
          const s = s0 * (c.act ? 1 : 0.72) * BIG[c.type];
          const jy = drawCartoon(sp.body, c, { pull: pulling, t: frame, s });
          sp.body.scale.x = c.dir;
          const shake = c.face < -0.55 && !c.moving ? Math.sin(frame * 1.9 + c.seed) * s * 0.12 : 0;
          sp.root.position.set((c.x ?? 0) + shake, c.y + jy);
          sp.root.rotation = c.fall > 0 ? -1.3 * c.dir : pulling ? -0.3 * c.dir : 0;
          sp.root.zIndex = c.y;
          sp.root.hitArea = new Rectangle(-s * 1.4, -s * 5.2, s * 2.8, s * 5.4);
          sp.bang.visible = c.bang > 0 && c.sayT === 0;
          sp.bang.position.set(0, -s * 5.3);
          sp.bang.style.fontSize = Math.max(14, s * 1.8);

          const showBubble = c.sayT > 0 && bubbleCount < MAX_BUBBLES;
          sp.bubble.visible = showBubble;
          if (showBubble) {
            bubbleCount++;
            if (sp.bubbleText.text !== c.say) sp.bubbleText.text = c.say;
            sp.bubbleText.style.fill = c.act > 0 ? COLORS.buy : c.act < 0 ? COLORS.sell : COLORS.ink;
            const w = sp.bubbleText.width + 14, h = 22;
            sp.bubbleBg.clear();
            sp.bubbleBg.roundRect(-w / 2, -h, w, h, 8).fill(0xffffff).stroke({ width: 1.5, color: COLORS.ink });
            sp.bubbleBg.poly([-4, 0, 0, 6, 4, 0]).fill(0xffffff);
            sp.bubbleText.position.set(0, -h / 2);
            sp.bubble.position.set(c.x ?? 0, c.y + jy - s * 5.6);
            sp.bubble.alpha = Math.min(1, c.sayT / 20);
          }
          // highlight the selected person
          if (selRef.current === i) {
            sp.body.ellipse(0, 0, s * 1.6, s * 0.5).stroke({ width: 2, color: 0xffcf33 });
          }
        });
      });
    })();

    return () => {
      alive = false;
      if (started) app.destroy(true, { children: true });
    };
  }, [run]);

  const cur = run.ticks[Math.max(0, Math.min(run.ticks.length - 1, Math.floor(t)))];
  const total = run.header.config.n_traders;
  const perCartoon = Math.round(total / run.header.agents.length);
  const sel = selected !== null ? { meta: run.header.agents[selected], st: cur.agents[selected] } : null;
  const worry = run.header.background.find((b) => b.from <= cur.day && cur.day <= b.to && b.drift_per_day < 0);
  const typeName = (k: TypeKey) => run.header.types.find((x) => x.key === k)?.name ?? k;

  return (
    <div className="tug">
      <div className="score">
        <div className="side sell">SELLERS {pct(cur.stats.sellers, total)}<small>of people · {Math.round(cur.stats.sell_money * 100)}% of the money</small></div>
        <div className="mid">${cur.price.toFixed(2)}<small>{change(cur.price, run.header.start_price)} since Oct 6</small></div>
        <div className="side buy">{pct(cur.stats.buyers, total)} BUYERS<small>of people · {Math.round(cur.stats.buy_money * 100)}% of the money</small></div>
      </div>
      <div className="scene" ref={host} aria-label="Tug of war between buyers and sellers. Click a person to see who they are." />
      {worry && <div className="worry">☁ Also pulling down: {worry.why}</div>}
      {sel && (
        <div className="who">
          <button className="close" onClick={() => setSelected(null)} aria-label="Close">×</button>
          <b>{typeName(sel.meta.type)}</b>
          <span>Mood: {moodWord(sel.st[0])} ({sel.st[0] > 0 ? "+" : ""}{sel.st[0]})</span>
          <span>Team: {sel.st[1] > 0 ? "buyers" : sel.st[1] < 0 ? "sellers" : "watching"}</span>
          <span>Heard the latest news: {sel.st[2] ? "yes" : "not yet"}</span>
          <span>Influence: {sel.meta.influence > 5 ? "big (many followers)" : "normal"}</span>
          {cartoonsRef.current[selected!]?.say && <span>Last said: "{cartoonsRef.current[selected!].say}"</span>}
        </div>
      )}
      <p className="note">Each cartoon stands for about {perCartoon} of the {total.toLocaleString()} simulated traders. Click a person to see who they are.</p>
    </div>
  );
}

/** Funds and other big-money traders are drawn bigger. */
const BIG: Record<TypeKey, number> = {
  retail_us: 1, retail_foreign: 1, options: 1, crypto_24h: 1, short: 1.15,
  hedge_fund: 1.45, active_fund: 1.45, index_fund: 1.6, market_maker: 1.2,
};

/** Half the rope's length. It depends only on the screen width, so the rope never grows or shrinks. */
function ropeHalf(W: number) {
  return W * 0.15;
}

function priceX(p: number, W: number) {
  return W * 0.06 + W * 0.88 * (Math.max(PRICE_MIN, Math.min(PRICE_MAX, p)) - PRICE_MIN) / (PRICE_MAX - PRICE_MIN);
}

function moveTo(c: Cartoon, tx: number, ty: number, speed: number) {
  if (c.x === null) { c.x = tx; c.y = ty; return; }
  const dx = tx - c.x, dy = ty - c.y, d = Math.hypot(dx, dy);
  // far away -> walk faster, so people always catch up after the price moves
  const v = Math.max(d * 0.04, speed) * (c.type === "options" || c.type === "crypto_24h" ? 1.3 : c.type.endsWith("fund") ? 0.8 : 1);
  if (d > v) { c.x += (dx / d) * v; c.y += (dy / d) * v; c.moving = d > 4; }
  else { c.x = tx; c.y = ty; c.moving = false; }
  if (c.act === 0) c.dir = dx < -0.5 ? -1 : dx > 0.5 ? 1 : c.dir;
}

const pct = (n: number, total: number) => `${Math.round((100 * n) / total)}%`;
const change = (p: number, p0: number) => `${p >= p0 ? "+" : ""}${((p / p0 - 1) * 100).toFixed(1)}%`;
const moodWord = (m: number) => (m > 55 ? "very happy" : m > 15 ? "hopeful" : m < -55 ? "panic" : m < -15 ? "worried" : "calm");
