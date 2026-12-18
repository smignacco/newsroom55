import { describe, expect, it } from "vitest";
import { briefSpeech, demoBriefStories, selectBrief } from "../src/lib/news/briefing";

const now = Date.UTC(2026, 11, 17, 23);
const stories = demoBriefStories(now);

describe("private bulletin prototype", () => {
  it("ranks impact ahead of recency and keeps the newest version of a topic once", () => {
    expect(selectBrief(stories, now, "essential", 24).map(s => s.topic))
      .toEqual(["road", "train", "appointments", "library"]);
  });

  it("keeps verified outcomes rather than optimistic promises", () => {
    expect(selectBrief(stories, now, "positive", 12).map(s => s.topic)).toEqual(["train", "appointments"]);
    expect(selectBrief(stories, now, "positive", 24).map(s => s.topic)).toEqual(["train", "appointments", "library"]);
    const [train] = stories;
    expect(selectBrief([{ ...train, sources: train.sources.slice(0, 1) }], now, "positive", 24)).toEqual([]);
  });

  it("does not resurrect good news when a newer report reverses it", () => {
    const [train] = stories;
    expect(selectBrief([train, { ...train, outcome: "setback", updatedAt: now }], now, "positive", 24)).toEqual([]);
  });

  it("excludes stale and future coverage and preserves uncertainty in playback", () => {
    const [train] = stories;
    expect(selectBrief([train], now + 25 * 3600000, "positive", 24)).toEqual([]);
    expect(selectBrief([train], now - 2 * 3600000, "positive", 24)).toEqual([]);
    expect(briefSpeech(train)).toContain("aucune date n’a été confirmée");
  });
});
