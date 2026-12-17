import { describe, expect, it } from "vitest";
import { captionsEnabled, selectTextTrack } from "../src/lib/video/captions";

describe("mobile captions", () => {
  it("follows mute in auto and honors both manual overrides", () => {
    expect(captionsEnabled("auto", true)).toBe(true);
    expect(captionsEnabled("auto", false)).toBe(false);
    expect(captionsEnabled("on", false)).toBe(true);
    expect(captionsEnabled("off", true)).toBe(false);
  });

  it("shows one text track, respects the active track and leaves metadata alone", () => {
    const tracks = [
      { kind: "captions", mode: "disabled" },
      { kind: "subtitles", mode: "showing" },
      { kind: "metadata", mode: "hidden" },
    ] as TextTrack[];
    selectTextTrack(tracks, true);
    expect(tracks.map(t => t.mode)).toEqual(["disabled", "showing", "hidden"]);
    selectTextTrack(tracks, false);
    expect(tracks.map(t => t.mode)).toEqual(["disabled", "disabled", "hidden"]);
    selectTextTrack(tracks, true);
    expect(tracks.map(t => t.mode)).toEqual(["showing", "disabled", "hidden"]);
  });

  it("supports feeds without captions", () => {
    expect(() => selectTextTrack([], true)).not.toThrow();
  });
});
