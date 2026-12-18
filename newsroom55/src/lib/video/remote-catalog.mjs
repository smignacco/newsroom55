import { storedDirect } from "./direct-catalog-state.mjs";
import { probeCandidate, probeCatalogUrl } from "./catalog-probe.mjs";

const activeProbes = new Map();
const failures = new Map();

export const activeCatalogCondition = "(c.catalog_source = 'iptv-org-ca' OR c.catalog_source LIKE 'iptv-org:%') AND c.status NOT IN ('catalog-removed', 'catalog-unsubscribed')";

export function searchCatalog(db, query) {
  const term = String(query || "").trim().slice(0, 80);
  const rows = db.prepare(`
    SELECT c.id, c.name, c.adapter, c.stream_ref, c.stream_referrer, c.group_title, c.catalog_source, c.tvg_id,
      COALESCE(p.name, CASE WHEN c.catalog_source = 'iptv-org-ca' THEN 'Canada' END) AS playlist
    FROM tv_channels c
    LEFT JOIN iptv_playlists p ON c.catalog_source = 'iptv-org:' || p.playlist_key
    WHERE (${activeCatalogCondition})
      AND (instr(lower(c.name), lower(?)) > 0 OR instr(lower(coalesce(c.tvg_id,'')), lower(?)) > 0
        OR instr(lower(coalesce(c.group_title,'')), lower(?)) > 0
        OR instr(lower(coalesce(p.name,'')), lower(?)) > 0)
    ORDER BY CASE WHEN lower(c.name) = lower(?) THEN 0
      WHEN instr(lower(c.name), lower(?)) = 1 THEN 1
      WHEN instr(lower(c.name), lower(?)) > 0 THEN 2 ELSE 3 END,
      c.enabled DESC, c.name COLLATE NOCASE, c.id
    LIMIT 51`).all(term, term, term, term, term, term, term);
  return {
    more: rows.length > 50,
    channels: rows.slice(0, 50).map(row => ({
      id: row.id, name: row.name, group: row.group_title, playlist: row.playlist,
      direct: storedDirect(db, row) ? "ready" : row.adapter === "hls" && probeCandidate(row.stream_ref || "", row.stream_referrer) ? "unverified" : "unsupported",
    })),
  };
}

const countryColumn = `CASE
  WHEN c.catalog_source = 'iptv-org-ca' THEN 'CA'
  WHEN c.catalog_source GLOB 'iptv-org:[a-z][a-z].m3u' OR c.catalog_source GLOB 'iptv-org:[a-z][a-z]_*.m3u' THEN upper(substr(c.catalog_source,10,2))
  WHEN coalesce(c.tvg_id,'') GLOB '*.[a-zA-Z][a-zA-Z]' THEN upper(substr(c.tvg_id,-2))
  ELSE '' END`;

/** Mobile-only catalogue. Page on the server; never return stream URLs. */
export function mobileCatalog(db, query, requestedCountry, requestedPage, includeCountries = false) {
  const term = String(query || "").trim().slice(0, 80);
  const country = /^(?:[A-Z]{2}|unknown)$/.test(requestedCountry ?? "") ? requestedCountry : "";
  const page = Number.isSafeInteger(requestedPage) ? Math.max(0, Math.min(1000, requestedPage)) : 0;
  const candidates = `(${activeCatalogCondition}) AND c.adapter = 'hls' AND coalesce(c.stream_ref,'') != ''`;
  const fields = `FROM tv_channels c LEFT JOIN iptv_playlists p ON c.catalog_source = 'iptv-org:' || p.playlist_key`;
  const rows = db.prepare(`
    SELECT c.id,c.name,c.adapter,c.stream_ref,c.stream_referrer,c.group_title,c.catalog_source,c.tvg_id,
      p.name AS playlist, ${countryColumn} AS country
    ${fields}
    WHERE ${candidates} AND (? = '' OR ${countryColumn} = ?)
      AND (instr(lower(c.name),lower(?)) > 0 OR instr(lower(coalesce(c.tvg_id,'')),lower(?)) > 0
        OR instr(lower(coalesce(c.group_title,'')),lower(?)) > 0 OR instr(lower(coalesce(p.name,'')),lower(?)) > 0)
    ORDER BY CASE WHEN ? = '' THEN CASE ${countryColumn} WHEN 'CA' THEN '00' WHEN '' THEN 'ZZZ' ELSE ${countryColumn} END ELSE '' END,
      CASE WHEN lower(c.name) = lower(?) THEN 0 WHEN instr(lower(c.name),lower(?)) = 1 THEN 1 ELSE 2 END,
      c.name COLLATE NOCASE, c.id LIMIT 41 OFFSET ?`)
    .all(country, country === "unknown" ? "" : country, term,term,term,term,term,term,term,page*40);
  const countries = includeCountries
    ? db.prepare(`SELECT DISTINCT ${countryColumn} AS country FROM tv_channels c WHERE ${candidates}`).all()
      .map(row => row.country || "unknown")
    : undefined;
  return { countries, more: rows.length > 40 && page < 1000, channels: rows.slice(0, 40).map(row => ({
    id: row.id, name: row.name, group: row.group_title, playlist: row.playlist, country: row.country || "unknown",
    direct: storedDirect(db,row) ? "ready" : probeCandidate(row.stream_ref,row.stream_referrer) ? "unverified" : "unsupported",
  })) };
}

function catalogRow(db, id) {
  return db.prepare(`
    SELECT c.id, c.adapter, c.stream_ref, c.stream_referrer, c.catalog_source, c.tvg_id FROM tv_channels c
    WHERE c.id = ? AND ${activeCatalogCondition} AND c.adapter = 'hls'`).get(id);
}

export function readyCatalogChannel(db, id) {
  const row = catalogRow(db, id);
  return Boolean(row && storedDirect(db, row));
}

/** @returns {Promise<"ready" | "missing" | "unsupported" | "busy" | "unreachable" | "changed">} */
export async function prepareCatalogChannel(db, id, probe = probeCatalogUrl) {
  const row = catalogRow(db, id);
  if (!row) return "missing";
  if (storedDirect(db, row)) return "ready";
  const url = probeCandidate(row.stream_ref || "", row.stream_referrer);
  if (!url) return "unsupported";
  const key = row.id + ":" + url.href;
  if (activeProbes.has(key)) return activeProbes.get(key);
  if (activeProbes.size >= 2) return "busy";
  if ((failures.get(key) ?? 0) > Date.now()) return "unreachable";
  const pending = (async () => {
    try {
      const origins = await probe(url);
      const fresh = catalogRow(db, id);
      if (fresh?.stream_ref !== row.stream_ref || fresh.stream_referrer !== row.stream_referrer) return /** @type {const} */ ("changed");
      db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .run("iptv_direct_" + id, JSON.stringify({ url: row.stream_ref, origins }));
      return /** @type {const} */ ("ready");
    } catch {
      if (failures.size >= 256) failures.delete(failures.keys().next().value);
      failures.set(key, Date.now() + 60_000);
      return /** @type {const} */ ("unreachable");
    } finally {
      activeProbes.delete(key);
    }
  })();
  activeProbes.set(key, pending);
  return pending;
}
