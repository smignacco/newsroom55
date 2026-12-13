import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HlsPlayer } from "@/components/newsroom/HlsPlayer";
import type { PublicChannel } from "@/lib/video/player";

const harness = vi.hoisted(() => ({
  effects: [] as (() => void | (() => void))[],
  video: null as unknown,
  useVideoRef: true,
  players: [] as Array<{
    manifest: string;
    destroy: ReturnType<typeof vi.fn>;
    emit: (event: string, data?: { fatal: boolean }) => void;
  }>,
}));

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useEffect: (effect: () => void | (() => void)) => harness.effects.push(effect),
  useRef: () => {
    if (!harness.useVideoRef) return { current: null };
    harness.useVideoRef = false;
    return { current: harness.video };
  },
}));

vi.mock("hls.js", () => ({
  default: class FakeHls {
    static Events = { MANIFEST_PARSED: "manifest", ERROR: "hls-error" };
    static isSupported() { return true; }
    manifest = "";
    private callbacks = new Map<string, (event: string, data?: { fatal: boolean }) => void>();
    constructor() { harness.players.push(this); }
    on(event: string, callback: (event: string, data?: { fatal: boolean }) => void) {
      this.callbacks.set(event, callback);
    }
    emit(event: string, data?: { fatal: boolean }) { this.callbacks.get(event)?.(event, data); }
    loadSource(url: string) { this.manifest = url; }
    attachMedia() {}
    destroy = vi.fn();
  },
}));

class FakeVideo extends EventTarget {
  dataset: Record<string,string> = {};
  currentTime = 0;
  src = "";
  paused = true;
  muted = true;
  volume = 1;
  constructor(readonly native: boolean) { super(); }
  canPlayType() { return this.native ? "maybe" : ""; }
  play = vi.fn(async () => {
    this.paused = false;
    this.dispatchEvent(new Event("playing"));
  });
  pause() { this.paused = true; }
  removeAttribute(name: string) { if (name === "src") this.src = ""; }
  load() { this.currentTime = 0; }
}

function mount(id: number, native = false, muted = true) {
  const video = new FakeVideo(native);
  const onState = vi.fn();
  harness.video = video;
  harness.useVideoRef = true;
  HlsPlayer({ channel: { id, name: `Channel ${id}` } as PublicChannel, muted, volume: 0.35, concurrentStreams: 4, onState });
  const effects = harness.effects.splice(0).map((effect) => effect());
  const stop = () => effects.forEach((cleanup) => cleanup?.());
  cleanups.push(stop);
  return { video, onState, stop };
}

let cleanups: Array<() => void>;
let requests: Array<{ url: string; signal: AbortSignal }>;
let respond: (url: string, attempt: number) => Promise<Response>;
const flush = () => vi.advanceTimersByTimeAsync(0);
const freshUrl = (attempt: number) => Promise.resolve(new Response(JSON.stringify({ playbackUrl: `https://video.example/live/${attempt}` })));

beforeEach(() => {
  vi.useFakeTimers();
  const doc = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("document", doc);
  cleanups = [];
  requests = [];
  harness.effects = [];
  harness.players = [];
  respond = (_url, attempt) => freshUrl(attempt);
  vi.stubGlobal("fetch", vi.fn((url: string, opts: { signal: AbortSignal }) => {
    requests.push({ url, signal: opts.signal });
    return respond(url, requests.length);
  }));
});

afterEach(() => {
  cleanups.forEach((stop) => stop());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("HLS tile recovery", () => {
  it("reacquires a direct URL after a fatal error and leaves the other tile alone", async () => {
    const one = mount(1, false, false);
    const two = mount(2);
    await flush();
    const [first, second] = harness.players;
    first.emit("manifest");
    second.emit("manifest");
    first.emit("hls-error", { fatal: false });
    first.emit("hls-error", { fatal: true });
    first.emit("hls-error", { fatal: true });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(requests.map(({ url }) => url)).toEqual([
      "/api/video/channels/1", "/api/video/channels/2", "/api/video/channels/1",
    ]);
    expect(first.destroy).toHaveBeenCalledTimes(1);
    expect(second.destroy).not.toHaveBeenCalled();
    expect(harness.players[2].manifest).toContain("/live/3");
    harness.players[2].emit("manifest");
    expect(one.onState).toHaveBeenLastCalledWith("playing");
    expect(two.onState).toHaveBeenLastCalledWith("playing");
    expect([one.video.muted, one.video.volume]).toEqual([false, 0.35]);
  });

  it("shows a non-compatible source without retrying it or affecting other tiles", async () => {
    respond = (url, attempt) => url.endsWith("/11")
      ? Promise.resolve(new Response(null,{status:409})) : freshUrl(attempt);
    const failed = mount(11);
    const peer = mount(12);
    await flush();
    harness.players[0].emit("manifest");
    peer.video.currentTime = 10;
    await vi.advanceTimersByTimeAsync(15_000);
    expect(failed.onState).toHaveBeenLastCalledWith("error","Source non compatible avec le direct.");
    expect(peer.video.dataset.transport).toBe("direct");
    expect(requests.map(x=>x.url)).toEqual(["/api/video/channels/11","/api/video/channels/12"]);
    expect(harness.players[0].destroy).not.toHaveBeenCalled();
  });

  it("recovers a native stream that silently freezes without any media error", async () => {
    const slot = mount(3, true);
    await flush();
    slot.video.dispatchEvent(new Event("loadedmetadata"));
    slot.video.currentTime = 8;
    await vi.advanceTimersByTimeAsync(2_000);
    expect(slot.onState).toHaveBeenLastCalledWith("playing");
    await vi.advanceTimersByTimeAsync(24_000);
    expect(requests).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(4_000);
    expect(requests).toHaveLength(2);
    expect(slot.video.src).toBe("https://video.example/live/2");
    slot.video.dispatchEvent(new Event("loadedmetadata"));
    expect(slot.onState).toHaveBeenLastCalledWith("playing");
  });

  it("abandons a hung initial request and ignores a stale response", async () => {
    let resolveStale!: (response: Response) => void;
    respond = (_url, attempt) => attempt === 1
      ? new Promise((resolve) => { resolveStale = resolve; })
      : freshUrl(attempt);
    const slot = mount(4, true);
    await vi.advanceTimersByTimeAsync(32_000);
    expect(requests[0].signal.aborted).toBe(true);
    expect(slot.video.src).toBe("https://video.example/live/2");
    resolveStale(await freshUrl(1));
    await flush();
    expect(slot.video.src).toBe("https://video.example/live/2");
  });

  it("recovers from a fetch rejection and stops scheduled retries on unmount", async () => {
    respond = () => Promise.reject(new Error("offline"));
    const slot = mount(5);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(requests.length).toBeGreaterThan(3);
    slot.stop();
    const count = requests.length;
    await vi.advanceTimersByTimeAsync(180_000);
    expect(requests).toHaveLength(count);
  });

  it("skips frame checks when the board is hidden and allows a grace period on return", async () => {
    const slot = mount(6, true);
    await flush();
    slot.video.dispatchEvent(new Event("loadedmetadata"));
    slot.video.currentTime = 10;
    await vi.advanceTimersByTimeAsync(2_000);
    Object.assign(document, { hidden: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(120_000);
    Object.assign(document, { hidden: false });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(requests).toHaveLength(1);
  });

  it("shows a browser autoplay block without continuously reconnecting", async () => {
    const slot = mount(7, true);
    slot.video.play.mockRejectedValueOnce(new DOMException("Blocked", "NotAllowedError"));
    await flush();
    slot.video.dispatchEvent(new Event("loadedmetadata"));
    await vi.advanceTimersByTimeAsync(180_000);
    expect(slot.onState).toHaveBeenLastCalledWith("error", expect.stringContaining("Lecture automatique bloquée"));
    expect(requests).toHaveLength(1);
    document.dispatchEvent(new Event("pointerdown"));
    await flush();
    expect(slot.onState).toHaveBeenLastCalledWith("playing");
    expect(requests).toHaveLength(1);
  });
});
