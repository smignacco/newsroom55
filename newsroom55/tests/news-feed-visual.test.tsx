import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NewsFeed } from "../src/components/newsroom/NewsFeed";
import { BOARD_HEADLINE_LIMIT } from "../src/lib/news/aggregator";
import type { NewsStory } from "../src/lib/news/aggregator";

function story(id: number, priority: NewsStory["priority"] = "NORMAL"): NewsStory {
  return {
    id,
    title: `Manchette ${id} — titre assez long pour deux lignes`,
    url: `https://example.com/${id}`,
    summary: null,
    category: "Canada",
    published_at: new Date(Date.now() - id * 60_000).toISOString(),
    fetched_at: "2026-11-18T14:00:00.000Z",
    priority,
    source: "Test",
  };
}

describe("News chronology with a single priority", () => {
  it("pins a current alert once and keeps the other headlines in the timeline", () => {
    const headlines = Array.from({ length: BOARD_HEADLINE_LIMIT }, (_, index) =>
      story(index + 1, index === 0 ? "BREAKING" : "NORMAL"),
    );
    const html = renderToStaticMarkup(
      <NewsFeed
        headlines={headlines}
        category={null}
        timezone="America/Toronto"
        lastRefresh={null}
        refreshIntervalSec={180}
        breaking={headlines[0] ?? null}
        breakingMode="compact"
        onCategory={() => undefined}
        onOpen={() => undefined}
      />,
    );
    expect(BOARD_HEADLINE_LIMIT).toBe(16);
    expect(html.match(/<li class="lg-story\b/g)?.length).toBe(15);
    expect(html).toContain("nr-breaking-badge");
    expect(html).toContain("ALERTE");
    expect(html).toContain("lg-priority is-urgent");
    expect(html).toContain("Urgent");
    expect(html).toContain("Les plus récentes");
    expect(html.match(/Manchette 1 —/g)?.length).toBe(2); // Label title and single card, never a story row.
    expect(html).not.toContain("À la une");
    expect(html).not.toContain("nr-breaking-bar");
  });
});
