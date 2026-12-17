import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("subtitle-free Board playback", () => {
  it("enables caption parsers and track listeners only for the personal player", () => {
    const player = fs.readFileSync(
      path.join(process.cwd(), "src/components/newsroom/HlsPlayer.tsx"),
      "utf8",
    );
    const remote = fs.readFileSync(
      path.join(process.cwd(), "src/components/remote/RemoteControl.tsx"),
      "utf8",
    );

    expect(player).toMatch(/if \(personal\) \{[\s\S]*?textTracks.addEventListener/);
    expect(player).toContain("if (personal) hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED");
    expect(player).toContain("enableWebVTT: personal");
    expect(player).toContain("enableIMSC1: personal");
    expect(player).toContain("enableCEA708Captions: personal");
    expect(remote).not.toContain("SOUS-TITRES");
  });
});
