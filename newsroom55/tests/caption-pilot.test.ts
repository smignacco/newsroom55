import { expect, it } from "vitest";
import { assessCaptionCoverage, inspectCaptionTracks, parseSubtitlePlaylist, parseWebVtt, textSegmentEvidence } from "../src/lib/video/caption-pilot.mjs";

it("distinguishes embedded captions from selectable text without fetching video", () => {
  const found = inspectCaptionTracks(`#EXTM3U
#EXT-X-MEDIA:TYPE=CLOSED-CAPTIONS,GROUP-ID="cc",INSTREAM-ID="SERVICE1"
#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="French, Canada",LANGUAGE="fr-CA",URI="fr/index.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=100000
video.m3u8`);
  expect(found).toEqual({ hasEmbeddedCaptions: true, textTracks: [{ uri: "fr/index.m3u8", name: "French, Canada", language: "fr-CA", forced: false }] });
});

it("does not count unknown timestamps, an explicit gap, malformed text or video as coverage", () => {
  const [good, bad, unknown] = parseSubtitlePlaylist(`#EXTM3U
#EXT-X-MEDIA-SEQUENCE:42
#EXT-X-DISCONTINUITY-SEQUENCE:9
#EXT-X-PROGRAM-DATE-TIME:2026-12-17T12:00:00Z
#EXTINF:6,
caption42.vtt
#EXT-X-GAP
#EXTINF:6,
caption43.vtt
#EXT-X-DISCONTINUITY
#EXTINF:6,
caption44.vtt`);
  const cue = "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\n<v Anchor>Ce matin.\n";
  expect(good).toMatchObject({ sequence: 42, discontinuity: 9 });
  expect(textSegmentEvidence(good, cue)?.cues[0].text).toBe("Ce matin.");
  expect(textSegmentEvidence(bad, cue)).toBeNull();
  expect(textSegmentEvidence(unknown, cue)).toBeNull();
  expect(() => parseWebVtt("not text")).toThrow();
  expect(() => parseSubtitlePlaylist("#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI=\"key\"")).toThrow();
});

it("strictly measures 12 h and 24 h, with no inflation from repeats or silence", () => {
  const endMs = Date.parse("2026-12-17T12:00:00Z");
  const startMs = endMs - 86_400_000;
  const rows = Array.from({ length: 96 }, (_, i) => ({
    startMs: startMs + i * 900_000, endMs: startMs + (i + 1) * 900_000, cues: [{ text: "Échantillon." }],
  }));
  expect(assessCaptionCoverage(rows, { endMs }).ready).toBe(true);
  expect(assessCaptionCoverage(rows.slice(48), { endMs }).ready).toBe(false);
  expect(assessCaptionCoverage(rows.slice(48), { endMs, hours: 12 }).ready).toBe(true);
  expect(assessCaptionCoverage(rows.filter((_, i) => i !== 20), { endMs }).largestGapMs).toBe(900_000);
  expect(assessCaptionCoverage(rows.filter((_, i) => i !== 20), { endMs }).ready).toBe(false);
  expect(assessCaptionCoverage(rows.map(r => ({ ...r, cues: [] })), { endMs }).ready).toBe(false);
  expect(assessCaptionCoverage([...rows, ...rows], { endMs }).fraction).toBe(1);
});
