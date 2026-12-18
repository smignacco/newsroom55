import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { publicCatalogAsset, publicV4 } from "./catalog-probe.mjs";
import { inspectCaptionTracks, parseSubtitlePlaylist, parseWebVtt } from "./caption-pilot.mjs";

/** @typedef {{ status: "compatible" | "embedded" | "not-declared" | "not-live" | "unverified", language?: string | null, anchored?: boolean }} CaptionCompatibility */

const sourceAsset = (raw, base, origins, kind) => {
  const url = publicCatalogAsset(raw, base);
  const extension = kind === "text" ? /\.(?:web)?vtt$/i : /\.m3u8$/i;
  if (!url || url.search || !origins.has(url.origin) || !/^\/[a-z0-9/_\-.]+$/i.test(url.pathname)
      || !extension.test(url.pathname)) throw Error("Caption asset not approved");
  return url;
};

async function boundedText(url, kind, signal) {
  const ips = await lookup(url.hostname, { family: 4, all: true });
  if (!ips.length || ips.some(ip => !publicV4(ip.address))) throw Error("Only public addresses are allowed");
  signal.throwIfAborted();
  return await new Promise((resolve, reject) => {
    const req = request(url, {
      method: "GET", agent: false, family: 4, autoSelectFamily: false, signal,
      lookup: (_hostname, _options, callback) => callback(null, ips[0].address, 4),
    }, res => {
      res.on("error", reject);
      const type = String(res.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
      const accepted = kind === "text" ? ["text/vtt","text/plain"] : ["application/vnd.apple.mpegurl","application/x-mpegurl","audio/mpegurl","text/plain"];
      const limit = 128 * 1024;
      if (res.statusCode !== 200 || !accepted.includes(type) || Number(res.headers["content-length"]) > limit) {
        res.destroy(); reject(Error("Unexpected caption response")); return;
      }
      let bytes = 0;
      const chunks = [];
      res.on("data", chunk => {
        bytes += chunk.length;
        if (bytes > limit) { res.destroy(); reject(Error("Caption response too large")); }
        else chunks.push(chunk);
      });
      res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    });
    req.on("error", reject);
    req.end();
  });
}

let count = 0;

/**
 * Inspect an HLS master and only explicit subtitle renditions. Never requests a
 * video/audio playlist, media fragment, key, redirect, or unapproved origin.
 * @param {URL} source
 * @param {string[]} allowedOrigins
 * @param {(url: URL, kind: "playlist" | "text", signal: AbortSignal) => Promise<string>} load
 * @returns {Promise<CaptionCompatibility>}
 */
export async function inspectCaptionCompatibility(source, allowedOrigins = [], load = boundedText) {
  if (count >= 2) return { status: "unverified" };
  count++;
  const signal = AbortSignal.timeout(6000);
  let onAbort;
  try {
    const timeout = new Promise((_, reject) => {
      onAbort = () => reject(Error("Caption check timed out"));
      signal.addEventListener("abort", onAbort, { once: true });
    });
    const origins = new Set([source.origin, ...allowedOrigins.slice(0, 4)]);
    const read = (raw, base, kind) => {
      signal.throwIfAborted();
      return Promise.race([load(sourceAsset(raw, base, origins, kind), kind, signal), timeout]);
    };
    const master = await read(source.href, source, "playlist");
    const media = inspectCaptionTracks(master);
    const selectable = media.textTracks.filter(track => !track.forced);
    if (!selectable.length) {
      if (media.hasEmbeddedCaptions && !media.textTracks.length) return { status: "embedded" };
      return { status: /^#EXT-X-STREAM-INF:/m.test(master) && !media.textTracks.length ? "not-declared" : "unverified" };
    }
    let vodCount = 0;
    const choices = selectable.slice(0, 2);
    for (const track of choices) {
      try {
        const playlistUrl = sourceAsset(track.uri, source, origins, "playlist");
        const playlist = await read(playlistUrl.href, source, "playlist");
        const segments = parseSubtitlePlaylist(playlist);
        if (/^#EXT-X-(?:ENDLIST|PLAYLIST-TYPE:VOD)\s*$/mi.test(playlist)) {
          vodCount++;
          continue;
        }
        for (const item of segments.filter(seg => !seg.gap).slice(-3).reverse()) {
          try {
            const text = await read(item.uri, playlistUrl, "text");
            if (parseWebVtt(text).length) {
              return {
                status: "compatible", language: /^[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,3}$/i.test(track.language ?? "") ? track.language : null,
                anchored: item.startMs !== null,
              };
            }
          } catch { /* Other text segments may still be available. */ }
        }
      } catch { /* Unauthorized or unreachable is not the same as absent. */ }
    }
    return { status: vodCount === choices.length ? "not-live" : "unverified" };
  } catch {
    return { status: "unverified" };
  } finally {
    signal.removeEventListener("abort", onAbort);
    count--;
  }
}
