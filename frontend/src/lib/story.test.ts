import { describe, expect, it } from "vitest";
import { STORY, captionFor } from "./story";
import data from "../../../data/events.json";

describe("story mode", () => {
  it("has a caption for every real news item", () => {
    for (const e of data.events) expect(STORY[e.id], e.id).toBeTruthy();
  });
  it("falls back to the news text for made-up news", () => {
    expect(captionFor({ id: "whatif_1", date: "", title: "Big order", text: "Wow.", status: "what if", tick: 5 })).toContain("Big order");
  });
});
