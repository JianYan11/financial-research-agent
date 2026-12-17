// Draws one lively cartoon trader with PixiJS Graphics.
// Coordinates are local: the feet are at (0, 0), and s is about the head radius.
import type { Graphics } from "pixi.js";
import type { TypeKey } from "../../lib/run";

export interface Cartoon {
  type: TypeKey;
  seed: number;
  skin: number;
  hair: number;
  shirt: number;
  face: number;      // shown mood, -1 sad to +1 happy (moves slowly to faceT)
  faceT: number;
  act: -1 | 0 | 1;   // -1 seller, 0 watcher, 1 buyer
  x: number | null;
  y: number;
  dir: 1 | -1;
  moving: boolean;
  bang: number;      // frames left to show "!" (just heard the news)
  say: string;
  sayT: number;      // frames left to show the speech bubble
  fall: number;      // frames left lying on the ground
}

const INK = 0x2a2320;
const SKINS = [0xf6d2b8, 0xe8b58f, 0xc98b5e, 0x8d5a3b, 0xffe0c2];
const HAIRS = [0x2b1d14, 0x5a3825, 0xd9a441, 0x1a1a1a, 0xa0522d];
const SHIRTS: Record<TypeKey, number[]> = {
  retail_us: [0xff8a3d, 0x3fa7f5, 0xf25c9a, 0xffc93c, 0x7bd389],
  retail_foreign: [0xff6f61, 0x48c9b0, 0xf7b733, 0xa98ae0],
  options: [0x8e5cf7, 0x6a3fd6],
  short: [0x2b2d35],
  hedge_fund: [0x23408e],
  active_fund: [0x4a5a6e],
  index_fund: [0x8a8f98],
  market_maker: [0x2f8f5b],
  crypto_24h: [0x2b2b2b, 0x5b2a86],
};

export function makeCartoon(type: TypeKey, rand: () => number): Cartoon {
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
  return {
    type, seed: rand() * 99, skin: pick(SKINS), hair: pick(HAIRS), shirt: pick(SHIRTS[type]),
    face: 0, faceT: 0, act: 0, x: null, y: 0, dir: 1, moving: false,
    bang: 0, say: "", sayT: 0, fall: 0,
  };
}

export interface Pose { pull: boolean; t: number; s: number }

/** Draw the body. Returns the vertical jump offset so the caller can move the container. */
export function drawCartoon(g: Graphics, a: Cartoon, { pull, t, s }: Pose): number {
  g.clear();
  const f = a.face;
  const cheer = f > 0.55 && !a.moving && !pull;
  const panic = f < -0.55;
  const ph = t * 0.35 + a.seed;
  const jy = cheer ? -Math.abs(Math.sin(t * 0.22 + a.seed)) * s * 1.3 : 0;
  const hip = -s * 1.5, sh = -s * 3.1, hy = -s * 4.1;

  // legs
  const step = a.moving ? Math.sin(ph) * s * 0.7 : pull ? Math.sin(t * 0.3 + a.seed) * s * 0.25 : 0;
  g.moveTo(-s * 0.3, hip).lineTo(-s * 0.35 + step, 0)
    .moveTo(s * 0.3, hip).lineTo(s * 0.35 - step, 0)
    .stroke({ width: s * 0.42, color: INK, cap: "round" });

  // body and costume
  const suit = a.type === "hedge_fund" || a.type === "active_fund" || a.type === "index_fund";
  g.roundRect(-s * 0.85, sh - s * 0.15, s * 1.7, hip - sh + s * 0.35, s * 0.55).fill(a.shirt);
  if (suit) {
    g.poly([-s * 0.35, sh - s * 0.1, s * 0.35, sh - s * 0.1, 0, sh + s * 0.6]).fill(0xffffff);
    g.rect(-s * 0.1, sh, s * 0.2, s * 0.9).fill(a.type === "index_fund" ? 0x3d6fb0 : 0xe0313b);
  }
  if (a.type === "market_maker") g.roundRect(-s * 0.55, sh + s * 0.3, s * 1.1, s * 1.1, s * 0.2).fill(0xf4f1e6);
  if (a.type === "short") g.circle(s * 0.4, sh + s * 0.5, s * 0.22).fill(0xe0313b);
  if (a.type === "crypto_24h") g.circle(0, sh + s * 0.6, s * 0.28).fill(0xf7931a);

  // arms
  const arm = (side: number) => {
    const bx = side * s * 0.8, by = sh + s * 0.15;
    g.moveTo(bx, by);
    if (pull) g.lineTo(bx + s * 1.6, by + s * 0.5);
    else if (cheer || panic) {
      const w = Math.sin(t * (panic ? 0.9 : 0.4) + a.seed + side) * s * 0.4;
      g.lineTo(bx + side * s * 0.6 + w, by - s * 1.5);
    } else if (a.moving) g.lineTo(bx + Math.sin(ph + (side > 0 ? Math.PI : 0)) * s * 0.6, by + s * 1.2);
    else if (side > 0 && usesPhone(a.type)) g.lineTo(bx + s * 0.2, by + s * 0.9).lineTo(bx - s * 0.4, by + s * 0.5);
    else g.lineTo(bx + side * s * 0.25, by + s * 1.2);
  };
  arm(-1); arm(1);
  g.stroke({ width: s * 0.38, color: a.shirt, cap: "round", join: "round" });

  const idle = !a.moving && !cheer && !panic && !pull;
  if (idle && usesPhone(a.type)) {
    g.rect(s * 0.25, sh + s * 0.25, s * 0.42, s * 0.62).fill(0x222222);
    g.rect(s * 0.3, sh + s * 0.3, s * 0.32, s * 0.45).fill(a.type === "crypto_24h" ? 0xf7931a : 0x7fd3ff);
  }
  if (idle && a.type === "active_fund") g.rect(-s * 1.4, sh + s * 1.1, s * 0.8, s * 0.6).fill(0x6b4a2b);

  // hood goes behind the head
  if (a.type === "crypto_24h") g.circle(0, hy + s * 0.1, s * 1.25).fill(a.shirt);
  // head
  g.circle(0, hy, s).fill(a.skin);
  drawHat(g, a, s, hy);
  drawFace(g, a, s, hy, t, panic);
  return jy;
}

function usesPhone(type: TypeKey) {
  return type === "retail_us" || type === "retail_foreign" || type === "options" || type === "crypto_24h";
}

function drawHat(g: Graphics, a: Cartoon, s: number, hy: number) {
  switch (a.type) {
    case "retail_us":
      g.arc(0, hy - s * 0.15, s * 1.02, Math.PI, 0).fill(a.shirt);
      g.rect(0, hy - s * 0.32, s * 1.35, s * 0.24).fill(a.shirt);
      break;
    case "retail_foreign":
      g.arc(0, hy - s * 0.2, s * 0.98, Math.PI * 1.05, -0.05).fill(a.hair);
      g.rect(-s, hy - s * 0.55, s * 2, s * 0.25).fill(0xffffff);
      g.circle(0, hy - s * 0.43, s * 0.12).fill(0xe0313b);
      break;
    case "options":
      g.arc(0, hy - s * 0.2, s * 0.98, Math.PI * 1.05, -0.05).fill(a.hair);
      g.arc(0, hy, s * 1.08, Math.PI * 1.1, -0.1).stroke({ width: s * 0.22, color: 0x333333 });
      g.rect(-s * 1.2, hy - s * 0.25, s * 0.35, s * 0.55).fill(0x333333);
      g.rect(s * 0.85, hy - s * 0.25, s * 0.35, s * 0.55).fill(0x333333);
      break;
    case "short":
      g.ellipse(0, hy - s * 0.75, s * 1.3, s * 0.25).fill(0x1d1e24);
      g.rect(-s * 0.75, hy - s * 1.5, s * 1.5, s * 0.8).fill(0x1d1e24);
      break;
    case "hedge_fund":
    case "active_fund":
      g.arc(0, hy - s * 0.25, s * 0.95, Math.PI * 1.1, -0.1).fill(a.hair);
      break;
    case "index_fund":
      g.arc(0, hy - s * 0.1, s * 0.98, Math.PI * 1.15, Math.PI * 1.35).fill(0xcfcfcf);
      g.arc(0, hy - s * 0.1, s * 0.98, Math.PI * 1.65, Math.PI * 1.85).fill(0xcfcfcf);
      break;
    case "market_maker":
      g.arc(0, hy - s * 0.2, s * 0.98, Math.PI * 1.05, -0.05).fill(a.hair);
      g.rect(-s * 1.05, hy - s * 0.6, s * 2.1, s * 0.22).fill(0x2f8f5b);
      g.poly([s * 0.2, hy - s * 0.6, s * 1.6, hy - s * 0.45, s * 0.2, hy - s * 0.38]).fill(0x3fbf7a);
      break;
    case "crypto_24h":
      break;
  }
}

function drawFace(g: Graphics, a: Cartoon, s: number, hy: number, t: number, panic: boolean) {
  const f = a.face;
  const blink = Math.floor(t + a.seed * 10) % 200 < 6;
  const sleepy = a.type === "index_fund" && a.act === 0;
  if (a.type === "short" && !panic) {
    g.roundRect(-s * 0.75, hy - s * 0.35, s * 1.5, s * 0.42, s * 0.15).fill(0x111111);
  } else if (blink || sleepy) {
    g.moveTo(-s * 0.5, hy - s * 0.1).lineTo(-s * 0.2, hy - s * 0.1)
      .moveTo(s * 0.2, hy - s * 0.1).lineTo(s * 0.5, hy - s * 0.1)
      .stroke({ width: s * 0.16, color: INK, cap: "round" });
  } else if (f > 0.55) {
    g.arc(-s * 0.35, hy, s * 0.2, Math.PI, 0).moveTo(s * 0.55, hy).arc(s * 0.35, hy, s * 0.2, 0, Math.PI, true)
      .stroke({ width: s * 0.16, color: INK, cap: "round" });
  } else if (panic) {
    for (const d of [-1, 1]) {
      g.circle(d * s * 0.35, hy - s * 0.1, s * 0.26).fill(0xffffff).stroke({ width: s * 0.1, color: INK });
      g.circle(d * s * 0.35, hy - s * 0.1, s * 0.09).fill(INK);
    }
  } else {
    for (const d of [-1, 1]) g.circle(d * s * 0.35, hy - s * 0.1, s * 0.13).fill(INK);
  }
  if (a.type === "active_fund" && !panic) {
    for (const d of [-1, 1]) g.circle(d * s * 0.35, hy - s * 0.1, s * 0.27).stroke({ width: s * 0.08, color: 0x333333 });
  }
  // eyebrows when worried
  if (f < -0.2) {
    g.moveTo(-s * 0.6, hy - s * 0.55).lineTo(-s * 0.15, hy - s * 0.45 - f * s * 0.2)
      .moveTo(s * 0.6, hy - s * 0.55).lineTo(s * 0.15, hy - s * 0.45 - f * s * 0.2)
      .stroke({ width: s * 0.14, color: INK, cap: "round" });
  }
  // mouth
  if (panic) g.ellipse(0, hy + s * 0.45, s * 0.22, s * 0.3).fill(0x5a1e1e);
  else {
    g.moveTo(-s * 0.35, hy + s * 0.4 - f * s * 0.12)
      .quadraticCurveTo(0, hy + s * 0.4 + f * s * 0.5, s * 0.35, hy + s * 0.4 - f * s * 0.12)
      .stroke({ width: s * 0.16, color: INK, cap: "round" });
  }
  // sweat drop when scared
  if (f < -0.45) {
    const dy = (t * 0.6 + a.seed * 7) % (s * 1.5);
    g.circle(s * 1.05, hy - s * 0.35 + dy, s * 0.18).fill(0x5ec8ff);
  }
}
