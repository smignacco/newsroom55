import { describe, expect, it } from "vitest";
import { directMediaOrigins, directPlaybackUrl } from "../src/lib/video/direct-playback.mjs";

describe("direct playback", () => {
  const rdi = "https://rcavlive.akamaized.net/hls/live/704026/canrdi/master.m3u8";
  it("permits a tested public manifest without any private metadata", () => {
    expect(directPlaybackUrl(rdi, null)).toBe(rdi);
    expect(directMediaOrigins).toContain("https://rcavlive.akamaized.net");
  });
  it("keeps unknown sources and sources with credentials, tokens or required referrers on relay", () => {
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
