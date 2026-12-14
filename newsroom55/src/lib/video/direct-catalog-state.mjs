import { probeCandidate, publicCatalogAsset } from "./catalog-probe.mjs";
import { directPlaybackUrl, knownPublicChannelManifest } from "./direct-playback.mjs";

export function isIptvCatalog(source) {
  return source === "iptv-org-ca" || source?.startsWith("iptv-org:") === true;
}

export function storedDirect(db, row) {
  if (!isIptvCatalog(row.catalog_source) || row.adapter !== "hls" || !row.stream_ref) return null;
  // Recover existing tiles by exact catalogue identity, including a stale
  // third-party Bloomberg entry. Never expose that entry's original URL.
  const initial = knownPublicChannelManifest(row.tvg_id)
    ?? directPlaybackUrl(row.stream_ref, row.stream_referrer);
  if (initial) return { url: initial, scoped: false, origins: [] };
  if (row.stream_referrer?.trim()) return null;
  const item = db.prepare("SELECT value FROM settings WHERE key = ?").get("iptv_direct_" + row.id);
  const source = probeCandidate(row.stream_ref, row.stream_referrer);
  if (!source || !item?.value) return null;
  if (item.value === row.stream_ref) return { url: source.href, scoped: true, origins: [source.origin] };
  try {
    const saved = JSON.parse(item.value);
    if (saved.url !== row.stream_ref || !Array.isArray(saved.origins) || saved.origins.length > 4 ||
        !saved.origins.includes(source.origin) ||
        !saved.origins.every(origin => typeof origin === "string" && publicCatalogAsset(origin)?.origin === origin)) return null;
    return { url: source.href, scoped: true, origins: /** @type {string[]} */ (saved.origins) };
  } catch { return null; }
}
