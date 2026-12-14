import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { BlockList, isIPv4 } from "node:net";

const restricted = new BlockList();
for (const [ip, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
]) restricted.addSubnet(ip, bits);

export function publicCatalogAsset(raw, base) {
  try {
    const url = new URL(raw, base);
    if (url.protocol !== "https:" || url.port || url.username || url.password || url.hash ||
        !/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/i.test(url.hostname) ||
        /\.(?:local|internal|localhost|test|invalid|example|onion)$/i.test(url.hostname)) return null;
    return url;
  } catch { return null; }
}

export function probeCandidate(raw, referrer) {
  const url = !referrer?.trim() && publicCatalogAsset(raw);
  return url && !url.search && /\.m3u8$/i.test(url.pathname) ? url : null;
}

export function publicV4(address) {
  return isIPv4(address) && !restricted.check(address);
}

const PROBE_ORIGIN = "https://newsroom55.invalid";

export function probeAllowsCors(value) {
  return value === "*" || value === PROBE_ORIGIN;
}

function load(url, ip, signal, manifest) {
  return new Promise((resolve, reject) => {
    const req = request(url, {
      method: "GET", family: 4, autoSelectFamily: false, agent: false, signal,
      lookup: (_hostname, _options, cb) => cb(null, ip, 4),
      headers: { origin: PROBE_ORIGIN, ...(!manifest && { range: "bytes=0-0" }) },
    }, res => {
      res.on("error", reject);
      if (![200, 206].includes(res.statusCode) || !probeAllowsCors(res.headers["access-control-allow-origin"])) {
        res.destroy();
        reject(new Error("HTTP ou accès navigateur incompatible"));
        return;
      }
      if (!manifest) { resolve(""); res.destroy(); return; }
      const chunks = [];
      let count = 0;
      res.on("data", chunk => {
        count += chunk.length;
        if (count > 128 * 1024) { reject(new Error("Manifeste trop gros")); res.destroy(); }
        else chunks.push(chunk);
      });
      res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    });
    req.on("error", reject);
    req.end();
  });
}
export function manifestAssets(body, url) {
  if (!body.startsWith("#EXTM3U") || /#EXT-X-(?:KEY|SESSION-KEY|DEFINE|CONTENT-STEERING):/i.test(body)) {
    throw new Error("Manifeste non pris en charge");
  }
  const lines = body.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const top = /^#EXT-X-STREAM-INF:/m.test(body);
  const paths = lines.flatMap(line => line.startsWith("#")
    ? [...line.matchAll(/\bURI="([^"]+)"/gi)].map(match => match[1])
    : [line]);
  if (paths.length === 0 || paths.length > 500) throw new Error("Manifeste vide ou trop complexe");
  const assets = paths.map(path => publicCatalogAsset(path, url));
  if (assets.some(asset => !asset)) throw new Error("Ressource externe non vérifiée");
  return { top, assets };
}

/** @param {URL} url
 * @param {{ lookup: (hostname: string, options: {family: 4, all: true}) => Promise<{address:string}[]>,
 * load: (url: URL, ip: string, signal: AbortSignal, manifest: boolean) => Promise<string> }} deps
 */
export async function probeCatalogUrl(url, deps = { lookup, load }) {
  const signal = AbortSignal.timeout(6500);
  // Pin a public DNS answer independently for each dependency. Never follow redirects.
  const pins = new Map();
  const abort = new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
  // Keep the timeout promise handled even if it fires after a successful probe.
  abort.catch(() => {});
  const pin = async (asset) => {
    if (pins.has(asset.origin)) return pins.get(asset.origin);
    if (pins.size >= 4) throw new Error("Trop de serveurs vidéo");
    const addresses = await Promise.race([
      deps.lookup(asset.hostname, { family: 4, all: true }), abort,
    ]);
    if (!addresses.length || addresses.some(({ address }) => !publicV4(address))) throw new Error("Adresse non publique");
    const address = addresses[0].address;
    pins.set(asset.origin, address);
    return address;
  };
  const get = async (asset, manifest) => deps.load(asset, await pin(asset), signal, manifest);
  const probeMedia = async (manifest) => {
    // Sample a segment from every origin advertised by the rendition.
    const byOrigin = new Map(manifest.assets.map(asset => [asset.origin, asset]));
    for (const asset of byOrigin.values()) await get(asset, false);
  };
  const top = manifestAssets(await get(url, true), url);
  if (top.top) {
    const variants = [...new Map(top.assets.map(asset => [asset.href, asset])).values()];
    if (variants.length > 18) throw new Error("Trop de variantes");
    for (const variant of variants) {
      const media = manifestAssets(await get(variant, true), variant);
      if (media.top) throw new Error("Variantes imbriquées");
      await probeMedia(media);
    }
  } else {
    await probeMedia(top);
  }
  return [...pins.keys()];
}
