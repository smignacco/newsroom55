export type CaptionMode = "auto" | "on" | "off";

export function captionsEnabled(mode: CaptionMode, muted: boolean) {
  return mode === "on" || (mode === "auto" && muted);
}

/** Choose a single caption track; never touch chapters or timed metadata. */
export function selectTextTrack(tracks: TextTrack[], show: boolean) {
  const options = tracks.filter(t => t.kind === "captions" || t.kind === "subtitles");
  const selected = show ? options.find(t => t.mode === "showing")
    ?? options.find(t => t.mode === "hidden") ?? options[0] : undefined;
  for (const track of options) {
    const next = track === selected ? "showing" : "disabled";
    if (track.mode !== next) track.mode = next;
  }
}
