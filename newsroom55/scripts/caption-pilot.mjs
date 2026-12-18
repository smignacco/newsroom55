#!/usr/bin/env node
// Standalone, explicitly launched collector. No application/HA integration or AI.
import { readFile, appendFile, open } from "node:fs/promises";
import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { setTimeout as delay } from "node:timers/promises";
import { publicCatalogAsset, publicV4 } from "../src/lib/video/catalog-probe.mjs";
import { assessCaptionCoverage, parseSubtitlePlaylist, textSegmentEvidence } from "../src/lib/video/caption-pilot.mjs";

const HOUR = 3_600_000;
const LIMIT = 128 * 1024;
const EVIDENCE_LIMIT = 32 * 1024 * 1024;

function validate(config) {
  if (!Array.isArray(config) || config.length < 1 || config.length > 2) throw Error("Configure one or two authorized sources.");
  const used = new Set();
  return config.map(row => {
    const url = publicCatalogAsset(row?.textPlaylist);
    if (!url || url.search || !/^[a-z0-9_-]{1,40}$/i.test(row?.id ?? "") || used.has(row.id)
        || !url.pathname.endsWith(".m3u8")) throw Error("Invalid or duplicated caption source.");
    const prefix = url.pathname.slice(0, url.pathname.lastIndexOf("/") + 1);
    if (prefix.length <= 1 || !/^\/[a-z0-9/_\-.]+\/$/i.test(prefix)) throw Error("Use a dedicated caption directory.");
    used.add(row.id);
    return { id: row.id, url, prefix };
  });
}

async function load(url, source, subtitle = false) {
  // The manifest can never give the worker wider network authority.
  if (url.origin !== source.url.origin || !url.pathname.startsWith(source.prefix) || url.search || url.hash || !/^\/[a-z0-9/_\-.]+$/i.test(url.pathname)
      || (subtitle && !/\.(?:web)?vtt$/i.test(url.pathname))) throw Error("Caption asset outside approved path.");
  const timeout = AbortSignal.timeout(5500);
  let abort;
  try {
    const elapsed = new Promise((_, reject) => {
      abort = () => reject(Error("Caption request timed out"));
      timeout.addEventListener("abort", abort, { once: true });
    });
    const ips = await Promise.race([lookup(url.hostname, { family: 4, all: true }), elapsed]);
    if (!ips.length || ips.some(x => !publicV4(x.address))) throw Error("No approved public address.");
    return await new Promise((resolve, reject) => {
      const req = request(url, {
        method: "GET", agent: false, family: 4, autoSelectFamily: false, signal: timeout,
        lookup: (_host, _opts, cb) => cb(null, ips[0].address, 4),
      }, res => {
        res.on("error", reject);
        const type = String(res.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
        const expected = subtitle ? ["text/vtt", "text/plain"] : ["application/vnd.apple.mpegurl", "application/x-mpegurl", "audio/mpegurl", "text/plain"];
        if (res.statusCode !== 200 || !expected.includes(type) || Number(res.headers["content-length"]) > LIMIT) {
          res.destroy(); reject(Error("HTTP status or caption format not approved.")); return;
        }
        const chunks = [];
        let size = 0;
        res.on("data", chunk => {
          size += chunk.length;
          if (size > LIMIT) { res.destroy(); reject(Error("Caption response too large.")); }
          else chunks.push(chunk);
        });
        res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      });
      req.on("error", reject);
      req.end();
    });
  } finally { if (abort) timeout.removeEventListener("abort", abort); }
}

function report(rows, now) {
  return Object.fromEntries([...new Set(rows.map(row => row.id))].map(id => [
    id, [12, 24].map(hours => assessCaptionCoverage(rows.filter(row => row.id === id), { endMs: now, hours })),
  ]));
}

async function main() {
  const [mode, first, second] = process.argv.slice(2);
  if (mode === "--report" && first && !second) {
    const rows = (await readFile(first, "utf8")).split("\n").filter(Boolean).map(line => JSON.parse(line));
    console.log(JSON.stringify(report(rows, Date.now()), null, 2));
    return;
  }
  if (!["--run", "--probe"].includes(mode) || !first || !second) {
    throw Error("Usage: --run|--probe approved-sources.json evidence.ndjson | --report evidence.ndjson");
  }
  const sources = validate(JSON.parse(await readFile(first, "utf8")));
  // Pilot evidence includes text: new local file only, private permissions.
  // A resumed run uses a distinct file; never overwrite or append an unrelated capture.
  const f = await open(second, "wx", 0o600);
  await f.close();
  const start = Date.now(), end = start + (mode === "--probe" ? HOUR / 4 : 24 * HOUR);
  const evidence = [];
  let evidenceBytes = 0, stopped = false;
  const status = sources.map(source => ({ source, seen: new Set(), failures: 0 }));
  while (Date.now() < end && !stopped) {
    const tick = Date.now();
    for (const item of status) {
      if (Date.now() >= end || stopped) break;
      try {
        const playlist = await load(item.source.url, item.source);
        const pending = parseSubtitlePlaylist(playlist).filter(seg => !seg.gap && seg.startMs !== null && seg.endMs > start);
        // Bounded: rare large playlists do not result in a burst of historical requests.
        for (const seg of pending.slice(-12)) {
          if (Date.now() >= end || stopped) break;
          const key = `${seg.discontinuity}:${seg.sequence}:${seg.startMs}`;
          if (item.seen.has(key)) continue;
          const url = publicCatalogAsset(seg.uri, item.source.url);
          if (!url) continue;
          try {
            const row = textSegmentEvidence(seg, await load(url, item.source, true));
            if (row) {
              const record = { id: item.source.id, ...row };
              const line = JSON.stringify(record) + "\n";
              const bytes = Buffer.byteLength(line);
              if (evidenceBytes + bytes > EVIDENCE_LIMIT) { stopped = true; break; }
              await appendFile(second, line, { mode: 0o600 });
              evidenceBytes += bytes;
              evidence.push(record);
              item.seen.add(key);
            }
          } catch { item.failures++; }
        }
      } catch { item.failures++; }
    }
    if (stopped) { console.error("Evidence limit reached; capture incomplete."); break; }
    await delay(Math.min(Math.max(0, end - Date.now()), Math.max(750, 5000 - (Date.now() - tick))));
  }
  const finalReport = report(evidence, end);
  if (stopped) process.exitCode = 2;
  console.log(JSON.stringify(Object.fromEntries(status.map(({source, failures}) => [
    source.id, { failures, observedSegments: evidence.filter(row => row.id === source.id).length,
      nonemptySegments: evidence.filter(row => row.id === source.id && row.cues.length > 0).length, coverage: finalReport[source.id] ?? [12,24].map(hours => assessCaptionCoverage([], { endMs: end, hours })) },
  ])), null, 2));
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
