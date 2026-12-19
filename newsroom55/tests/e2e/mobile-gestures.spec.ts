import { expect, test } from "@playwright/test";

test("mobile touch selects audio, holds and swaps without remounting, and fades titles during playback", async ({ browser, request }) => {
  const { ADMIN_USERNAME: username, ADMIN_PASSWORD: password } = process.env;
  test.skip(!username || !password, "Requires a local test account");
  const login = await request.post("/api/auth/login", { data: { username, password } });
  expect(login.ok()).toBe(true);
  const context = await browser.newContext({
    storageState: await request.storageState(), hasTouch: true, isMobile: true,
    viewport: { width: 390, height: 844 },
  });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      localStorage.setItem("livegrid-mobile-favorites-v1", JSON.stringify([
        { id: 998701, name: "Test Canada" }, { id: 998702, name: "Test France" },
      ]));
      localStorage.removeItem("livegrid-mobile-channel");
      // Mock the native media lifecycle without downloading a broadcaster's video.
      const canPlay = HTMLMediaElement.prototype.canPlayType;
      HTMLMediaElement.prototype.canPlayType = function (type) {
        return type === "application/vnd.apple.mpegurl" ? "probably" : canPlay.call(this, type);
      };
      const src = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "src")!;
      Object.defineProperty(HTMLMediaElement.prototype, "src", {
        ...src,
        set(value: string) {
          if (!value.endsWith("test-mobile.m3u8")) return src.set!.call(this, value);
          queueMicrotask(() => this.dispatchEvent(new Event("playing")));
        },
      });
    });
    await page.route("**/api/video/channels/*?view=mobile", route => route.fulfill({ json: {
      playbackUrl: new URL("/test-mobile.m3u8", route.request().url()).href,
    } }));
    await page.goto("/mobile");
    await page.getByRole("button", { name: "2 flux", exact: true }).tap();
    const tile = (slot: number) => page.locator(`[data-mobile-tile="${slot}"]`);
    const surface = (slot: number) => tile(slot).locator("[data-reorder]");
    const a = page.getByLabel("Flux vidéo Test Canada");
    const b = page.getByLabel("Flux vidéo Test France");
    await expect(page.locator('[data-playing="true"]')).toHaveCount(2);
    await a.evaluate(el => el.setAttribute("data-original", "canada"));
    await b.evaluate(el => el.setAttribute("data-original", "france"));
    await surface(1).tap();
    await expect(a).toHaveJSProperty("muted", true);
    await expect(b).toHaveJSProperty("muted", false);

    const first = (await surface(0).boundingBox())!;
    const second = (await surface(1).boundingBox())!;
    const center = (r: typeof first) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
    const client = await context.newCDPSession(page);
    await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [center(first)] });
    await expect(tile(0)).toHaveAttribute("data-drag-source", "true");
    await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [center(second)] });
    await expect(tile(1)).toHaveAttribute("data-drag-target", "true");
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

    await expect(tile(0).getByLabel("Flux vidéo Test France")).toHaveAttribute("data-original", "france");
    await expect(tile(1).getByLabel("Flux vidéo Test Canada")).toHaveAttribute("data-original", "canada");
    await expect(a).toHaveJSProperty("muted", true);
    await expect(b).toHaveJSProperty("muted", false);
    const mosaic = page.locator("[data-mobile-mosaic]");
    await expect(mosaic).toHaveAttribute("data-chrome", "false");
    await expect(tile(0).getByRole("button", { name: "Case 1 : Test France" }).locator("..")).toHaveCSS("opacity", "0");
    await surface(1).tap();
    await expect(mosaic).toHaveAttribute("data-chrome", "true");
    await expect(a).toHaveJSProperty("muted", false);
    await expect(b).toHaveJSProperty("muted", true);

    // Drag cancelled by the OS must not change order or accidentally unmute.
    await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [center(first)] });
    await expect(tile(0)).toHaveAttribute("data-drag-source", "true");
    await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [center(second)] });
    await client.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
    await expect(tile(0)).toHaveAttribute("data-drag-source", "false");
    await expect(tile(0).getByLabel("Flux vidéo Test France")).toHaveCount(1);
    await expect(b).toHaveJSProperty("muted", true);

    await page.getByRole("button", { name: "Réglages de lecture" }).tap();
    await page.getByLabel("Échanger la case 2 avec").selectOption("0");
    await expect(tile(0).getByLabel("Flux vidéo Test Canada")).toHaveAttribute("data-original", "canada");
    await expect(a).toHaveJSProperty("muted", false);
  } finally { await context.close(); }
});
