// Offline parser and evidence gate for the text-only LiveGrid pilot.
// Does not request URLs, launch a collector, store content or call an AI.
const MAX = 1024 * 1024;
const HOUR = 60 * 60 * 1000;
const MINUTE = 60 * 1000;

function lines(input) {
  if (typeof input !== "string" || input.length > MAX) throw new Error("Invalid or oversized input");
  return input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
}

function hlsLines(input) {
  const result = lines(input).map(line => line.trim());
  if (result.shift() !== "#EXTM3U") throw new Error("Expected HLS playlist");
  return result;
}

export function inspectCaptionTracks(master) {
  const result = { textTracks: [], hasEmbeddedCaptions: false };
  for (const line of hlsLines(master)) {
    if (!line.startsWith("#EXT-X-MEDIA:")) continue;
    const attrs = new Map(Array.from(line.slice(13).matchAll(/(?:^|,)([A-Z0-9-]+)=("(?:[^"]*)"|[^,]+)/g),
      ([, key, value]) => [key, value.replace(/^"|"$/g, "")]));
    if (attrs.get("TYPE") === "CLOSED-CAPTIONS") result.hasEmbeddedCaptions = true;
    if (attrs.get("TYPE") === "SUBTITLES" && attrs.get("URI")) {
      result.textTracks.push({ uri: attrs.get("URI"), language: attrs.get("LANGUAGE") ?? null,
        name: attrs.get("NAME") ?? null, forced: attrs.get("FORCED") === "YES" });
    }
  }
  return result;
}

// Segments without a wall-clock anchor remain unverified. Never infer absolute
// coverage from fetch time or extrapolate across a discontinuity.
export function parseSubtitlePlaylist(playlist) {
  let sequence = 0, discontinuity = 0, cursor = null, duration = null, gap = false;
  const segments = [];
  for (const line of hlsLines(playlist)) {
    if (line.startsWith("#EXT-X-STREAM-INF:") || line.startsWith("#EXT-X-BYTERANGE:") || line.startsWith("#EXT-X-MAP:")) {
      throw new Error("Unsupported playlist for the WebVTT-only pilot");
    }
    if (line.startsWith("#EXT-X-KEY:") && !/^#EXT-X-KEY:METHOD=NONE(?:,|$)/.test(line)) throw new Error("Encrypted text is not supported");
    if (line.startsWith("#EXT-X-MEDIA-SEQUENCE:")) sequence = safeIndex(line.slice(22));
    else if (line.startsWith("#EXT-X-DISCONTINUITY-SEQUENCE:")) discontinuity = safeIndex(line.slice(30));
    else if (line === "#EXT-X-DISCONTINUITY") { discontinuity += 1; cursor = null; }
    else if (line.startsWith("#EXT-X-PROGRAM-DATE-TIME:")) {
      const value = line.slice(25);
      const date = /\bT/.test(value) || /T\d/.test(value) ? Date.parse(value) : NaN;
      cursor = Number.isFinite(date) && /(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? date : null;
    } else if (line.startsWith("#EXTINF:")) {
      const value = line.slice(8).split(",")[0];
      if (!/^\d+(?:\.\d+)?$/.test(value)) throw new Error("Invalid duration");
      duration = Math.round(Number(value) * 1000);
      if (!Number.isSafeInteger(duration) || duration < 1 || duration > 120_000) throw new Error("Invalid duration");
    } else if (line === "#EXT-X-GAP") gap = true;
    else if (line && !line.startsWith("#")) {
      if (duration === null) throw new Error("Missing segment duration");
      const end = cursor === null ? null : cursor + duration;
      segments.push({ sequence, discontinuity, uri: line, gap, startMs: cursor, endMs: end });
      cursor = end; sequence += 1; duration = null; gap = false;
    }
  }
  return segments;
}

function safeIndex(value) {
  const number = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(number)) throw new Error("Invalid sequence");
  return number;
}

function vttTime(value) {
  const parts = value.match(/^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/);
  if (!parts) return NaN;
  return ((Number(parts[1] ?? 0) * 60 + Number(parts[2])) * 60 + Number(parts[3])) * 1000 + Number(parts[4]);
}

export function parseWebVtt(segment) {
  const input = lines(segment);
  if (!/^WEBVTT(?:[ \t].*)?$/.test(input[0])) throw new Error("Expected WebVTT text");
  const blocks = input.join("\n").split(/\n[ \t]*\n+/);
  if (blocks.shift().includes("-->")) throw new Error("Malformed WebVTT header");
  return blocks.flatMap(block => {
    const rows = block.trim().split("\n");
    if (!rows[0] || /^(NOTE(?:\s|$)|STYLE$|REGION$)/.test(rows[0])) return [];
    const timingIndex = rows[0].includes("-->") ? 0 : 1;
    const match = rows[timingIndex]?.match(/^(\S+)\s+-->\s+(\S+)(?:\s.*)?$/);
    if (!match) throw new Error("Malformed WebVTT cue");
    const start = vttTime(match[1]), end = vttTime(match[2]);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end <= start) throw new Error("Invalid WebVTT cue timestamps");
    const text = rows.slice(timingIndex + 1).join(" ").replace(/<[^<>]*>/g, "").replace(/\s+/g, " ").trim();
    return text ? [{ startMs: start, endMs: end, text }] : [];
  });
}

// Use only downloaded-and-validated text segments, recorded by an external
// authorized collector. Malformed input throws; gap/unanchored returns null.
export function textSegmentEvidence(segment, vtt) {
  if (segment.gap || !Number.isFinite(segment.startMs) || !Number.isFinite(segment.endMs)) return null;
  return { startMs: segment.startMs, endMs: segment.endMs, cues: parseWebVtt(vtt) };
}

/**
 * @param {{ startMs: number, endMs: number, cues: { text: string }[] }[]} evidence
 * @param {{ endMs?: number, hours?: number }} [window]
 */
export function assessCaptionCoverage(evidence, { endMs, hours = 24 } = {}) {
  if (![12, 24].includes(hours) || !Number.isSafeInteger(endMs)) throw new Error("Expected a 12 h or 24 h wall-clock window");
  const startMs = endMs - hours * HOUR;
  const ranges = [];
  const textBins = new Set();
  for (const item of evidence) {
    if (!item || !Array.isArray(item.cues) || !Number.isFinite(item.startMs) || !Number.isFinite(item.endMs)) continue;
    const start = Math.max(startMs, item.startMs), end = Math.min(endMs, item.endMs);
    if (end <= start) continue;
    ranges.push([start, end]);
    // Count the segment's bin, not an estimated absolute cue timestamp.
    if (item.cues.some(cue => typeof cue.text === "string" && cue.text.trim())) textBins.add(Math.floor((start - startMs) / (15 * MINUTE)));
  }
  ranges.sort((a, b) => a[0] - b[0]);
  let cursor = startMs, coveredMs = 0, largestGapMs = 0;
  for (const [start, end] of ranges) {
    if (end <= cursor) continue;
    largestGapMs = Math.max(largestGapMs, start - cursor);
    coveredMs += end - Math.max(cursor, start);
    cursor = end;
  }
  largestGapMs = Math.max(largestGapMs, endMs - cursor);
  const fraction = coveredMs / (hours * HOUR);
  // Pilot editorial threshold: segment continuity alone does not prove coverage.
  const ready = fraction >= .95 && largestGapMs <= 5 * MINUTE && textBins.size >= hours * 2;
  return { hours, startMs, endMs, coveredMs, fraction, largestGapMs, nonemptyQuarterHours: textBins.size, ready };
}
