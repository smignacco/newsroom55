"use client";

import { useEffect, useState } from "react";
import type { NewsStory } from "@/lib/news/aggregator";
import { CATEGORIES, CATEGORY_SHORT } from "@/lib/news/classify";
import { EditorialTimeline } from "./EditorialTimeline";

export function NewsFeed({
  headlines,
  category,
  timezone,
  lastRefresh,
  refreshIntervalSec,
  breaking,
  breakingMode = "compact",
  onCategory,
  onOpen,
}: {
  headlines: NewsStory[];
  category: string | null;
  timezone: string;
  lastRefresh: string | null;
  refreshIntervalSec: number;
  breaking: NewsStory | null;
  breakingMode?: "compact" | "banner" | "off";
  onCategory: (c: string | null) => void;
  onOpen: (story: NewsStory) => void;
}) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const lastRefreshMs = lastRefresh ? Date.parse(lastRefresh) : NaN;
  const remaining = Number.isFinite(lastRefreshMs)
    ? Math.max(
        0,
        Math.ceil((lastRefreshMs + refreshIntervalSec * 1000 - now) / 1000),
      )
    : null;
  const refreshLabel =
    remaining == null
      ? "Synchronisation initiale"
      : remaining === 0
        ? "Actualisation imminente"
        : `Actualisation ${Math.floor(remaining / 60)
            .toString()
            .padStart(2, "0")}:${(remaining % 60).toString().padStart(2, "0")}`;

  const breakingLevel = breaking?.priority === "BREAKING" ? "breaking" : breaking ? "important" : "idle";

  return (
    <section className="nr-news">
      <div className="nr-section-head">
        <h2>Fil de nouvelles</h2>
        <div className="nr-news-head-meta">
          {breakingMode !== "off" ? (
            <span
              className={`nr-breaking-badge is-${breakingLevel}`}
              title={breaking?.title ?? "Aucune alerte"}
            >
              {breakingLevel === "breaking"
                ? "ALERTE"
                : breakingLevel === "important"
                  ? "IMPORTANT"
                  : "FIL"}
            </span>
          ) : null}
          <span className="nr-kicker nr-refresh-indicator" suppressHydrationWarning>{refreshLabel}</span>
        </div>
      </div>
      <div className="nr-filters">
        <button
          type="button"
          aria-pressed={category === null}
          className={`nr-filter ${category === null ? "active" : ""}`}
          onClick={() => onCategory(null)}
        >
          Tout
        </button>
        {CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={category === c}
            className={`nr-filter ${category === c ? "active" : ""}`}
            onClick={() => onCategory(c)}
          >
            {CATEGORY_SHORT[c] ?? c}
          </button>
        ))}
      </div>
      <EditorialTimeline
        stories={headlines}
        priority={breakingMode === "compact" && (category === null || category === breaking?.category) ? breaking : null}
        timezone={timezone}
        now={now}
        onOpen={onOpen}
        empty="En attente de nouvelles dans cette catégorie."
      />
    </section>
  );
}
