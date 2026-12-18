// Live mode: talk to the Python server (backend/api/server.py) over a WebSocket.
import { useEffect, useRef, useState } from "react";
import type { Header, NewsEvent, Run, Tick } from "./run";

export interface WhatIf { title: string; text: string; retail: number; pros: number; value: number }

export interface Live {
  run: Run | null;
  status: "connecting" | "open" | "closed";
  start: (opts: { seed: number; source: "hand" | "llm"; speed: number }) => void;
  pause: () => void;
  resume: () => void;
  speed: (v: number) => void;
  inject: (w: WhatIf) => void;
}

/** The server address: same host as the page (Vite forwards /ws to the Python server). */
export function liveUrl(): string {
  const q = new URLSearchParams(location.search).get("server");
  if (q) return q;
  return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`;
}

export function useLive(url: string): Live {
  const ws = useRef<WebSocket | null>(null);
  const runRef = useRef<Run | null>(null);
  const [, setVersion] = useState(0);
  const [status, setStatus] = useState<Live["status"]>("connecting");

  useEffect(() => {
    const sock = new WebSocket(url);
    ws.current = sock;
    let pending = false;
    // Many ticks can arrive per frame; redraw at most once per frame
    const bump = () => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => { pending = false; setVersion((v) => v + 1); });
    };
    sock.onopen = () => {
      setStatus("open");
      sock.send(JSON.stringify({ cmd: "start", seed: 3, source: "hand", speed: 10 }));
    };
    sock.onclose = () => setStatus("closed");
    sock.onerror = () => setStatus("closed");
    sock.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.kind === "header") runRef.current = { header: m as Header, ticks: [] };
      else if (m.kind === "tick" && runRef.current) runRef.current.ticks.push(m as Tick);
      else if (m.kind === "event" && runRef.current) {
        const { kind: _k, ...ev } = m;
        const events = [...runRef.current.header.events, ev as NewsEvent].sort((a, b) => a.tick - b.tick);
        runRef.current = { ...runRef.current, header: { ...runRef.current.header, events } };
      }
      bump();
    };
    return () => sock.close();
  }, [url]);

  const send = (o: object) => ws.current?.readyState === WebSocket.OPEN && ws.current.send(JSON.stringify(o));
  return {
    run: runRef.current && runRef.current.ticks.length ? runRef.current : null,
    status,
    start: (o) => send({ cmd: "start", ...o }),
    pause: () => send({ cmd: "pause" }),
    resume: () => send({ cmd: "resume" }),
    speed: (v) => send({ cmd: "speed", value: v }),
    inject: (w) => send({ cmd: "inject", ...w }),
  };
}
