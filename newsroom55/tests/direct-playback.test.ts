import { storedDirect } from "../src/lib/video/direct-catalog-state.mjs";
import { describe, expect, it } from "vitest";
import { directMediaOrigins, directPlaybackUrl } from "../src/lib/video/direct-playback.mjs";

describe("direct playback", () => {
  const rdi = "https://rcavlive.akamaized.net/hls/live/704026/canrdi/master.m3u8";
  it("permits a tested public manifest without any private metadata", () => {
    expect(directPlaybackUrl(rdi, null)).toBe(rdi);
    expect(directMediaOrigins).toContain("https://rcavlive.akamaized.net");
  });
  it("recovers existing financial-news tiles by exact IPTV identity", () => {
    const db = { prepare: () => { throw new Error("known URLs don't need a stored approval"); } };
    const row = { id: 42, adapter: "hls", catalog_source: "iptv-org:us.m3u",
      stream_ref: "http://old.example.com/broken.m3u8", stream_referrer: null };
    expect(storedDirect(db, { ...row, tvg_id: "YahooFinance.us@SD" })).toEqual({
      url: "https://d1ewctnvcwvvvu.cloudfront.net/playlist.m3u8", scoped: false, origins: [],
    });
    expect(storedDirect(db, { ...row, tvg_id: "BloombergTV.us@US" })).toEqual({
      url: "https://www.bloomberg.com/media-manifest/streams/us.m3u8", scoped: false, origins: [],
    });
    expect(storedDirect(db, { ...row, tvg_id: "BloombergTV.us@Plus" })?.url).toMatch(/phoenix-us\.m3u8$/);
    expect(storedDirect(db, { ...row, catalog_source: null, tvg_id: "BloombergTV.us@US" })).toBeNull();
  });
  it("canonicalizes the public Bloomberg master and authorizes only the two exact media hosts", () => {
    const base = "https://bloomberg.com/media-manifest/streams/";
    expect(directPlaybackUrl(base + "us.m3u8", null)).toBe("https://www.bloomberg.com/media-manifest/streams/us.m3u8");
    expect(directPlaybackUrl(base + "qt.m3u8", null)).toBeNull();
    expect(directPlaybackUrl(base + "us.m3u8?token=abc", null)).toBeNull();
    expect(directPlaybackUrl("https://d1ewctnvcwvvvu.cloudfront.net/another.m3u8", null)).toBeNull();
    expect(directMediaOrigins).toContain("https://liveproduseast.global.ssl.fastly.net");
    expect(directMediaOrigins).toContain("https://liveprodusphoenixeast.akamaized.net");
  });
  it("keeps unknown sources and sources with credentials, tokens or required referrers blocked", () => {
    for (const url of [
      rdi.replace("https://", "http://"),
      rdi.replace(".net/", ".net.example/"),
      rdi.replace("https://", "https://user:pass@"),
      rdi.replace(".net/", ".net:444/"),
      rdi + "?access=secret",
      rdi.replace("master.m3u8", "secret.txt"),
      rdi.replace("canrdi", "other"),
      "https://127.0.0.1/hls/live/1/canrdi/master.m3u8",
    ]) expect(directPlaybackUrl(url, null), url).toBeNull();
    expect(directPlaybackUrl(rdi, "https://example.com")).toBeNull();
  });
});
