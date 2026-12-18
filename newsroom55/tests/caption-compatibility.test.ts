import { expect, it } from "vitest";
import { inspectCaptionCompatibility } from "../src/lib/video/caption-compatibility.mjs";

const source = new URL("https://news.example.com/master.m3u8");
const channel = '#EXT-X-STREAM-INF:BANDWIDTH=1200000\nvideo/manifest.m3u8';
const playlist = '#EXTM3U\n#EXT-X-PROGRAM-DATE-TIME:2026-12-17T00:00:00Z\n#EXTINF:6,\nsegment1.webvtt';
const vtt = 'WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nDu texte.';
const subtitles = (uri: string) => `#EXT-X-MEDIA:TYPE=SUBTITLES,LANGUAGE="fr-CA",GROUP-ID="texte",URI="${uri}"`;

function mock(entries: Record<string,string>) {
  const calls: Array<[string,string]> = [];
  return { calls, load: async (url: URL, kind: string) => {
    calls.push([url.href,kind]);
    if (!(url.href in entries)) throw Error("No permitted content");
    return entries[url.href];
  } };
}

it("reads only a separately advertised subtitle playlist and WebVTT", async () => {
  const { load, calls } = mock({
    [source.href]: `#EXTM3U\n${subtitles("s/captions.m3u8")}\n${channel}`,
    "https://news.example.com/s/captions.m3u8": playlist,
    "https://news.example.com/s/segment1.webvtt": vtt,
  });
  await expect(inspectCaptionCompatibility(source, [], load)).resolves.toEqual({
    status: "compatible", language: "fr-CA", anchored: true,
  });
  expect(calls).toEqual([
    [source.href,"playlist"], ["https://news.example.com/s/captions.m3u8","playlist"], ["https://news.example.com/s/segment1.webvtt","text"],
  ]);
});

it("distinguishes embedded tracks and no declaration, and never samples video to decide", async () => {
  const { load, calls } = mock({ [source.href]: `#EXTM3U\n#EXT-X-MEDIA:TYPE=CLOSED-CAPTIONS,INSTREAM-ID="SERVICE1"\n${channel}` });
  await expect(inspectCaptionCompatibility(source, [], load)).resolves.toEqual({ status: "embedded" });
  expect(calls).toEqual([[source.href,"playlist"]]);
  await expect(inspectCaptionCompatibility(source, [], mock({ [source.href]: "#EXTM3U\n" + channel }).load))
    .resolves.toEqual({ status: "not-declared" });
});

it("does not label unavailable, silent, or external renditions compatible", async () => {
  const external = mock({ [source.href]: `#EXTM3U\n${subtitles("https://outside.example.org/sub.m3u8")}\n${channel}` });
  await expect(inspectCaptionCompatibility(source, [], external.load)).resolves.toEqual({ status: "unverified" });
  expect(external.calls).toHaveLength(1);
  const empty = mock({
    [source.href]: `#EXTM3U\n${subtitles("s/captions.m3u8")}\n${channel}`,
    "https://news.example.com/s/captions.m3u8": playlist,
    "https://news.example.com/s/segment1.webvtt": "WEBVTT\n\n",
  });
  await expect(inspectCaptionCompatibility(source, [], empty.load)).resolves.toEqual({ status: "unverified" });
});

it("does not classify recorded or video disguised as a text playlist as eligible", async () => {
  const recorded = mock({
    [source.href]: `#EXTM3U\n${subtitles("s/captions.m3u8")}\n${channel}`,
    "https://news.example.com/s/captions.m3u8": playlist + "\n#EXT-X-ENDLIST",
  });
  await expect(inspectCaptionCompatibility(source, [], recorded.load)).resolves.toEqual({ status: "not-live" });
  expect(recorded.calls).toHaveLength(2);
  const mislabeled = mock({
    [source.href]: `#EXTM3U\n${subtitles("s/captions.m3u8")}\n${channel}`,
    "https://news.example.com/s/captions.m3u8": "#EXTM3U\n#EXTINF:6,\nvideo.ts",
  });
  await expect(inspectCaptionCompatibility(source, [], mislabeled.load)).resolves.toEqual({ status: "unverified" });
  expect(mislabeled.calls).toHaveLength(2);
});
