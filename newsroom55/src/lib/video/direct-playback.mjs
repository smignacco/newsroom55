// Public catalogue CDNs tested for a CORS-enabled manifest, variant and segment.
// This is deliberately an exact origin list, shared with the TV gateway CSP.
const approvedPaths = new Map([
  ["https://rcavlive.akamaized.net", /^\/hls\/live\/\d+\/can[a-z0-9_-]+\/[-\w]+\.m3u8$/i],
  ["https://rcavlive-dai.akamaized.net", /^\/hls\/live\/\d+\/can[a-z0-9_-]+\/[-\w]+\.m3u8$/i],
  ["https://tvalive.akamaized.net", /^\/hls\/live\/\d+\/tvan\d+\/[-\w]+\.m3u8$/i],
  ["https://citynewsregional.akamaized.net", /^\/hls\/live\/\d+\/Regional_Live_\d+\/[-\w]+\.m3u8$/i],
  ["https://amagi-streams.akamaized.net", /^\/hls\/live\/\d+\/cbc[-\w]+\/[-\w]+\.m3u8$/i],
  ["https://aka-live1050.delivery.roku.com", /^\/[a-f0-9-]{36}\/t2-origin\/out\/v1\/live\.m3u8$/i],
]);

export const directMediaOrigins = Object.freeze([...approvedPaths.keys()]);

/** @param {string} streamRef @param {string|null} referrer */
export function directPlaybackUrl(streamRef, referrer) {
  if (referrer?.trim() || !streamRef.startsWith("https://")) return null;
  try {
    const url = new URL(streamRef);
    if (url.username || url.password || url.search || url.hash || url.port) return null;
    if (!approvedPaths.get(url.origin)?.test(url.pathname)) return null;
    // Re-serialize, never forward raw input or keep credentials.
    return url.href;
  } catch {
    return null;
  }
}
