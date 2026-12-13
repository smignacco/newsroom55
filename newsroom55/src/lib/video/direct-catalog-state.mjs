import { directPlaybackUrl } from "./direct-playback.mjs";

export function isIptvCatalog(source) {
  return source === "iptv-org-ca" || source?.startsWith("iptv-org:") === true;
}

export function storedDirect(db, row) {
  if (!isIptvCatalog(row.catalog_source) || row.adapter !== "hls" || !row.stream_ref) return null;
  const initial = directPlaybackUrl(row.stream_ref, row.stream_referrer);
  if (initial) return { url: initial, scoped: false };
  if (row.stream_referrer?.trim()) return null;
  const item = db.prepare("SELECT value FROM settings WHERE key = ?").get("iptv_direct_" + row.id);
  if (item?.value !== row.stream_ref) return null;
  return { url: row.stream_ref, scoped: true };
}
