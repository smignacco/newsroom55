import { describe, expect, it } from "vitest";
import { buildNewsTimeline, canPinPublishedStory } from "../src/lib/news/timeline";

const now = Date.parse("2026-12-16T15:00:00Z");
const zone = "America/Toronto";
const rows = [
  { id: 1, published_at: "2026-12-16T14:12:00Z" },
  { id: 2, published_at: "2026-12-16T14:41:00Z" },
  { id: 3, published_at: "2026-12-16T13:54:00Z" },
  { id: 4, published_at: null, fetched_at: "2026-12-16T14:59:00Z" },
  { id: 5, published_at: "2026-12-16T15:01:00Z" },
  { id: 6, published_at: "2026-12-16T04:59:00Z" },
];
describe("LiveGrid news chronology", () => {
  it("orders by real publication time and removes the pinned item from the feed", () => {
    const { groups, undated } = buildNewsTimeline(rows, zone, now, 1);
    expect(groups.map(group => group.hour)).toEqual(["09 h", "08 h", "23 h"]);
    expect(groups.flatMap(group => group.stories.map(story => story.id))).toEqual([2,3,6]);
    expect(groups[2].date).toMatch(/15/);
    expect(undated.map(story => story.id)).toEqual([4,5]);
  });
  it("does not fabricate an alert from an old, missing or future timestamp", () => {
    expect(canPinPublishedStory(rows[0].published_at, now)).toBe(true);
    expect(canPinPublishedStory(rows[3].published_at, now)).toBe(false);
    expect(canPinPublishedStory(rows[4].published_at, now)).toBe(false);
    expect(canPinPublishedStory("2026-12-15T15:00:00Z", now)).toBe(false);
  });
});
