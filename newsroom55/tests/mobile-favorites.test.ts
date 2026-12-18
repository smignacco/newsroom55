import { expect, it } from "vitest";
import { encodeFavorites, restoreFavorites } from "../src/lib/video/mobile-favorites";

it("distinguishes the default channel lineup from an intentionally empty list", () => {
  expect(restoreFavorites(null)).toBeNull();
  expect(restoreFavorites("INVALID")).toBeNull();
  expect(restoreFavorites("[]")).toEqual([]);
});

it("deduplicates saved channels and persists no playback configuration", () => {
  const saved = restoreFavorites(JSON.stringify([
    { id: 8, name: "LCN", mediaOrigins: ["https://test.example"] },
    { id: 8, name: "Duplicated" }, { id: "4", name: "Invalid" }, { id: 5, name: "France 24" },
  ]))!;
  expect(saved.map(c => c.id)).toEqual([8, 5]);
  expect(encodeFavorites(saved)).toBe('[{"id":8,"name":"LCN"},{"id":5,"name":"France 24"}]');
});
