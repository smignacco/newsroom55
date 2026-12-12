import { getDb } from "@/lib/database";
import { isFreshAlert } from "@/lib/news/breaking";
import { VERIFIED_SOURCES } from "@/lib/news/verified-sources";
import type { NewsStory } from "@/lib/news/aggregator";
import { marketStatusPayload } from "@/lib/markets/service";

const outlets = new Map(VERIFIED_SOURCES.map((source) => [source.url, source.name]));
const indices: Record<string, string> = { SPX: "S&P 500", IXIC: "Nasdaq", TSX: "S&P/TSX", "USD/CAD": "USD/CAD" };
const sourceFilter = [...outlets.keys()].map(() => "?").join(", ");
let current: {expiresAt: number; value: ReturnType<typeof readPublicDesk>} | undefined;

function readPublicDesk() {
  const rows = getDb().prepare(`SELECT n.id, n.title, n.category, n.published_at, n.fetched_at, n.priority, s.url AS feed
    FROM news_items n JOIN news_sources s ON s.id = n.source_id
    WHERE n.hidden = 0 AND s.enabled = 1 AND s.url IN (${sourceFilter})
    ORDER BY CASE WHEN datetime(COALESCE(n.published_at,n.fetched_at)) > datetime('now','-24 hours')
      THEN CASE n.priority WHEN 'BREAKING' THEN 0 WHEN 'IMPORTANT' THEN 1 ELSE 2 END ELSE 2 END,
      COALESCE(n.published_at,n.fetched_at) DESC LIMIT 16`).all(...outlets.keys()) as
    Array<Pick<NewsStory, "id" | "title" | "category" | "published_at" | "fetched_at" | "priority"> & {feed: string}>;
  const headlines = rows.map(({id, title, category, published_at, fetched_at, priority, feed}) => ({
    id, title, category, published_at, fetched_at, priority, source: outlets.get(feed) ?? "Média public",
  }));
  const alert = headlines.find((story) => story.priority !== "NORMAL" && isFreshAlert(story)) ?? null;
  const market = marketStatusPayload().quotes.flatMap(({symbol, price, changePct, currency, asOf, status}) =>
    !Object.hasOwn(indices, symbol) || price == null || !Number.isFinite(price) ? [] :
      [{symbol, name: indices[symbol], price, changePct, currency, asOf, status}],
  );
  return {headlines, alert, market};
}

export function getPublicChaletDesk() {
  const now = Date.now();
  if (!current || now >= current.expiresAt) current = {expiresAt: now + 15_000, value: readPublicDesk()};
  return current.value;
}
export type PublicChaletDesk = ReturnType<typeof getPublicChaletDesk>;
