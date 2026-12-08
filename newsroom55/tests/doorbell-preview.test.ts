import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST, GET } from "@/app/api/doorbell/route";
import { GET as getCamera } from "@/app/api/doorbell/camera/route";
import { doorbellDeadline, previewSlot } from "@/lib/doorbell/window";

const origin = "http://board.test";
const key = "ad".repeat(32);
let cookie = "";

function req(path: string, authenticated = true) {
  return new NextRequest(origin + path, { headers: authenticated && cookie ? {cookie} : {} });
}
function pairing(input: string, from = origin) {
  return new NextRequest(origin + "/api/doorbell", {
    method: "POST", headers: { origin: from, "x-doorbell-display-key": input },
  });
}

describe("aperçu de sonnette sur écran autorisé", () => {
  beforeEach(() => {
    vi.stubEnv("HA_BASE_URL", "http://ha.test:8123");
    vi.stubEnv("HA_TOKEN", "private-ha-token");
    vi.stubEnv("DOORBELL_CAMERA_ENTITY", "camera.entrance_test");
    vi.stubEnv("DOORBELL_AUTOMATION_ENTITY", "automation.bell_test");
    vi.stubEnv("DOORBELL_DISPLAY_KEY", key);
    cookie = "";
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("expulse les événements anciens ou futurs et conserve les sources du Board", () => {
    const now = Date.now();
    for (const age of [-1, 30_000, 31_000]) {
      expect(doorbellDeadline(new Date(now - age).toISOString(), now)).toBeNull();
    }
    expect(doorbellDeadline(new Date(now - 500).toISOString(), now)).toBe(now + 29_500);
    expect(previewSlot([], null, null)).toBe(-1);
    expect(previewSlot([1], 1, 1)).toBe(0);
    expect(previewSlot([1, 2, 3], 3, 1)).toBe(1);
    expect(previewSlot([1, 2], 2, 1)).toBe(1);
  });

  it("n’ouvre aucun flux sans appairage et refuse le cross-origin", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect((await getCamera(req("/api/doorbell/camera", false))).status).toBe(401);
    expect((await GET(req("/api/doorbell", false))).status).toBe(401);
    expect((await POST(pairing(key, "http://other.test"))).status).toBe(403);
    expect((await POST(pairing("bc".repeat(32)))).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("ne transmet que le flux fixe et à l’intérieur de la fenêtre", async () => {
    const paired = await POST(pairing(key));
    expect(paired.status).toBe(200);
    const setCookie = paired.headers.get("set-cookie")!;
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).not.toContain(key);
    cookie = setCookie.split(";")[0];
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({state: "on", attributes: {last_triggered: new Date(Date.now() - 1000).toISOString()}}))
      .mockResolvedValueOnce(new Response("frame", {headers: {"content-type": "multipart/x-mixed-replace; boundary=frame"}}));
    vi.stubGlobal("fetch", fetchMock);
    expect((await (await GET(req("/api/doorbell"))).json()).remainingMs).toBeGreaterThan(0);
    const video = await getCamera(req("/api/doorbell/camera?entity=camera.other"));
    expect(video.status).toBe(200);
    expect(video.headers.get("cache-control")).toBe("private, no-store");
    expect(await video.text()).toBe("frame");
    expect(fetchMock.mock.calls[1][0]).toBe("http://ha.test:8123/api/camera_proxy_stream/camera.entrance_test");
    vi.stubEnv("DOORBELL_AUTOMATION_ENTITY", "automation.no_recent_event");
    fetchMock.mockResolvedValueOnce(Response.json({state: "on", attributes: {last_triggered: "2020-01-01T00:00:00Z"}}));
    expect((await getCamera(req("/api/doorbell/camera"))).status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
