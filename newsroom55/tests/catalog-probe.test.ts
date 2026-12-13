import { describe, expect, it } from "vitest";
import { manifestAssets, probeCandidate, probeCatalogUrl, publicV4 } from "../src/lib/video/catalog-probe.mjs";

const url = new URL("https://video.channel.example.com/live/index.m3u8");

describe("IPTV preflight", () => {
  it("rejects private/special address space, non-HTTPS and credentials", () => {
    for (const ip of ["0.0.0.0", "127.0.0.1", "100.104.183.51", "169.254.169.254", "192.168.1.1", "224.1.1.1", "::1"]) {
      expect(publicV4(ip), ip).toBe(false);
    }
    expect(publicV4("1.1.1.1")).toBe(true);
    for (const raw of ["http://video.channel.com/live.m3u8", "https://192.168.1.1/live.m3u8",
      "https://x:secret@video.channel.com/live.m3u8", "https://homeassistant.local/live.m3u8",
      "https://video.channel.com/live.m3u8?token=secret"]) expect(probeCandidate(raw, null), raw).toBeNull();
    expect(probeCandidate(url.href, "https://example.com")).toBeNull();
  });
  it("checks the selected host and follows only relative/same-origin HLS assets", async () => {
    const calls: Array<[string, string, boolean]> = [];
    await probeCatalogUrl(url, {
      lookup: async () => [{ address: "1.1.1.1", family: 4 }],
      load: async (asset, ip, _signal, manifest) => {
        calls.push([asset.pathname, ip, manifest]);
        if (asset.pathname === "/live/index.m3u8") return "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=10\nlow.m3u8\n";
        return "#EXTM3U\n#EXTINF:5,\nsegment.ts\n";
      },
    });
    expect(calls).toEqual([
      ["/live/index.m3u8", "1.1.1.1", true], ["/live/low.m3u8", "1.1.1.1", true],
      ["/live/segment.ts", "1.1.1.1", false],
    ]);
    expect(() => manifestAssets("#EXTM3U\n#EXTINF:5,\nhttps://elsewhere.example.com/a.ts", url)).toThrow();
    await expect(probeCatalogUrl(url, {
      lookup: async () => [{ address: "1.1.1.1", family: 4 }, { address: "10.1.2.3", family: 4 }],
      load: async () => { throw new Error("unexpected network call"); },
    })).rejects.toThrow("Adresse non publique");
  });
});
