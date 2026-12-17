import { describe, expect, it } from "vitest";
import { eventIndexAt, parseRun, priceAt, type Tick } from "./run";

const header = { kind: "header", events: [{ id: "a", tick: 0 }, { id: "b", tick: 10 }] };
const tick = (t: number, price: number) => ({ kind: "tick", t, price });

describe("parseRun", () => {
  it("reads the header and the ticks", () => {
    const text = [header, tick(0, 100), tick(1, 110)].map((m) => JSON.stringify(m)).join("\n");
    const run = parseRun(text + "\n");
    expect(run.header.kind).toBe("header");
    expect(run.ticks).toHaveLength(2);
  });
  it("also reads a JSON array", () => {
    const run = parseRun(JSON.stringify([header, tick(0, 100)]));
    expect(run.ticks).toHaveLength(1);
  });
  it("refuses a file without a header", () => {
    expect(() => parseRun(JSON.stringify(tick(0, 1)))).toThrow();
  });
});

describe("helpers", () => {
  it("finds the latest news", () => {
    const events = header.events as never;
    expect(eventIndexAt(events, 5)).toBe(0);
    expect(eventIndexAt(events, 10)).toBe(1);
  });
  it("blends the price between ticks", () => {
    const ticks = [tick(0, 100), tick(1, 110)] as unknown as Tick[];
    expect(priceAt(ticks, 0.5)).toBeCloseTo(105);
    expect(priceAt(ticks, 5)).toBe(110);
  });
});
