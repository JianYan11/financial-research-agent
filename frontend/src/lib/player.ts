import { useEffect, useRef, useState } from "react";

export interface Player {
  t: number;              // current tick, can be fractional
  playing: boolean;
  speed: number;          // ticks per second
  setT: (t: number) => void;
  setPlaying: (p: boolean) => void;
  setSpeed: (s: number) => void;
}

/** Moves time forward while playing. All screens read the same t. */
export function usePlayer(nTicks: number): Player {
  const [t, setTState] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(4);
  const tRef = useRef(0);

  useEffect(() => {
    if (!playing || nTicks === 0) return;
    let last = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      // rAF time can be a little earlier than performance.now(), so never go backwards
      const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
      last = now;
      const next = Math.min(nTicks - 1, tRef.current + dt * speed);
      tRef.current = next;
      setTState(next);
      if (next >= nTicks - 1) { setPlaying(false); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, nTicks]);

  const setT = (v: number) => {
    const c = Math.max(0, Math.min(nTicks - 1, v));
    tRef.current = c;
    setTState(c);
  };
  return { t, playing, speed, setT, setPlaying, setSpeed };
}
