import { GARCEAU_CONDITIONS, parseGarceauReport, type GarceauReport } from "./garceau-report";

const REFRESH = 5 * 60_000;
const RETRY = 60_000;
const MAX_STALE = 24 * 60 * 60_000;
const MAX_DOCUMENT = 2_000_000;

let cache: { report: GarceauReport; fetchedAt: number } | null = null;
let nextAttempt = 0;
let pending: Promise<void> | undefined;
let lastFailed = false;

async function refresh() {
  const response = await fetch(GARCEAU_CONDITIONS, {
    cache:"no-store", redirect:"error", signal:AbortSignal.timeout(8500),
    headers: {accept:"text/html","user-agent":"Newsroom55 (Ski Garceau conditions display)"},
  });
  if (!response.ok || !response.headers.get("content-type")?.includes("text/html") ||
      Number(response.headers.get("content-length") ?? 0) > MAX_DOCUMENT || !response.body) {
    await response.body?.cancel();
    throw new Error("Invalid Ski Garceau response");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let html = "";
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_DOCUMENT) throw new Error("Ski Garceau response too large");
      html += decoder.decode(value, {stream:true});
    }
    html += decoder.decode();
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
  const report = parseGarceauReport(html);
  if (!report) throw new Error("Ski Garceau report unavailable");
  cache = {report, fetchedAt: Date.now()};
}

export async function getGarceauConditions() {
  if (pending || Date.now() >= nextAttempt) {
    pending ??= refresh()
      .then(() => { lastFailed = false; nextAttempt = Date.now()+REFRESH; })
      .catch(() => { lastFailed = true; nextAttempt = Date.now()+RETRY; })
      .finally(() => { pending = undefined; });
    await pending;
  }
  const available = !!cache && Date.now()-cache.fetchedAt < MAX_STALE;
  return {
    report: available ? cache?.report ?? null : null,
    stale: available && lastFailed,
    fetchedAt: available && cache ? new Date(cache.fetchedAt).toISOString() : null,
  };
}
