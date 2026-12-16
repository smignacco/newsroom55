import { getDb } from "@/lib/database";
import { VERIFIED_SOURCES } from "@/lib/news/verified-sources";
import type { NewsStory } from "@/lib/news/aggregator";
import { marketStatusPayload } from "@/lib/markets/service";

const outlets = new Map(VERIFIED_SOURCES.map((source) => [source.url, source.name]));
const indices: Record<string, string> = { SPX: "S&P 500", IXIC: "Nasdaq", TSX: "S&P/TSX", "USD/CAD": "USD/CAD" };
const sourceFilter = [...outlets.keys()].map(() => "?").join(", ");
let current: {expiresAt: number; value: ReturnType<typeof readPublicDesk>} | undefined;

function readPublicDesk() {
  type PublicRow = Pick<NewsStory, "id" | "title" | "category" | "published_at" | "priority"> & { feed: string };
  const db = getDb();
  const scoped = `SELECT n.id, n.title, n.category, n.published_at, n.priority, s.url AS feed
    FROM news_items n JOIN news_sources s ON s.id = n.source_id
    WHERE n.hidden = 0 AND s.enabled = 1 AND s.url IN (${sourceFilter})`;
  const present = ({ feed, ...row }: PublicRow) => ({ ...row, source: outlets.get(feed) ?? "Média public" });
  const rows = db.prepare(`${scoped}
    ORDER BY datetime(n.published_at) DESC, datetime(n.fetched_at) DESC, n.id DESC LIMIT 16`).all(...outlets.keys()) as PublicRow[];
  const alertRow = db.prepare(`${scoped}
    AND n.priority IN ('BREAKING','IMPORTANT')
    AND datetime(n.published_at) > datetime('now','-24 hours')
    AND datetime(n.published_at) <= datetime('now')
    ORDER BY CASE n.priority WHEN 'BREAKING' THEN 0 ELSE 1 END, datetime(n.published_at) DESC LIMIT 1`).get(...outlets.keys()) as PublicRow | undefined;
  const headlines = rows.map(present);
  const alert = alertRow ? present(alertRow) : null;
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
