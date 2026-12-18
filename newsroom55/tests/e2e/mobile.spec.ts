import { expect, test } from "@playwright/test";

test("the mobile app is private and has its own install shortcut", async ({ request, page }) => {
  const snapshot = await request.get("/api/mobile");
  expect(snapshot.status()).toBe(401);
  expect((await request.get("/api/video/channels/1?view=mobile")).status()).toBe(401);
  const manifest = await request.get("/mobile/manifest.webmanifest");
  expect(await manifest.json()).toMatchObject({ start_url: "/mobile", display: "standalone" });
  await page.goto("/remote");
  await expect(page).toHaveURL(/\/admin\/login\?next=(?:%2F|\/)remote$/);
  await page.goto("/mobile");
  await expect(page).toHaveURL(/\/admin\/login\?next=(?:%2F|\/)mobile$/);
});

test("the iPhone can switch between news, a personal stream, and screen controls", async ({ page }) => {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  test.skip(!username || !password, "Requires a local test account");
  const login = await page.request.post("/api/auth/login", { data: { username, password } });
  expect(login.ok()).toBe(true);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/mobile");
    await expect(page).toHaveURL(url => url.pathname === "/mobile");
    const nav = page.getByRole("navigation", { name: "Navigation LiveGrid" });
    await nav.getByRole("button", { name: "Actualités" }).click();
    await expect(page.getByRole("heading", { name: "Actualités", exact: true })).toBeVisible();
    await expect(page.locator("video")).toHaveCount(0);
    await nav.getByRole("button", { name: "Écrans" }).click();
    await expect(page.getByRole("heading", { name: "Écrans", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Ski Garceau", exact: true })).toBeVisible();
    await nav.getByRole("button", { name: "Direct" }).click();
    await expect(page.getByRole("button", { name: "Catalogue" })).toBeVisible();
    await page.getByRole("button", { name: "4 flux", exact: true }).click();
    await expect(page.getByRole("button", { name: /^Case [1-4] :/ })).toHaveCount(4);
    await page.getByRole("button", { name: "Réglages de lecture" }).click();
    await page.getByLabel("Sous-titres").selectOption("off");
    await expect(page.getByLabel("Sous-titres")).toHaveValue("off");
    await page.getByRole("button", { name: "Fermer le panneau" }).click();
    const fullscreen = page.getByRole("button", { name: /^Plein écran :/ });
    const enabled = await fullscreen.evaluateAll(buttons => buttons.findIndex(el => !(el as HTMLButtonElement).disabled));
    if (enabled >= 0) {
      await fullscreen.nth(enabled).click();
      await expect(page.getByRole("button", { name: "Quitter le plein écran" })).toBeVisible();
      await expect(nav).toHaveCount(0);
      await expect(page.locator("video")).toHaveCount(1);
      await page.getByRole("button", { name: "Quitter le plein écran" }).click();
      await expect(nav).toBeVisible();
      await expect(fullscreen.nth(enabled)).toBeFocused();
    }
    await page.getByRole("button", { name: "1 flux", exact: true }).click();
    await expect(page.getByRole("button", { name: /^Case [1-4] :/ })).toHaveCount(1);
    expect(await page.locator("main").evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await page.goto("/remote");
    await expect(page).toHaveURL(/\/mobile\?vue=ecrans$/);
    await expect(nav.getByRole("button", { name: "Écrans" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("button", { name: "Ski Garceau", exact: true })).toBeVisible();
  }
});

test("mobile saves a channel by country and keeps one audible selection across switches", async ({ page }) => {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  test.skip(!username || !password, "Requires a local test account");
  await page.setViewportSize({ width: 390, height: 844 });
  const fixtures = [
    { id: 998701, name: "Test Canada", group: "Nouvelles", country: "CA", direct: "ready" },
    { id: 998702, name: "Test France", group: "Nouvelles", country: "FR", direct: "ready" },
  ];
  await page.route("**/api/mobile?**", async route => {
    const url = new URL(route.request().url());
    const country = url.searchParams.get("country");
    const q = url.searchParams.get("q") ?? "";
    await route.fulfill({ json: { countries: ["CA", "FR"], more: false,
      channels: fixtures.filter(c => (!country || c.country === country) && c.name.toLowerCase().includes(q.toLowerCase())) } });
  });
  await page.route("**/api/mobile", async route => {
    if (route.request().method() !== "POST") return route.continue();
    const request = route.request().postDataJSON();
    if (request.intent === "inspect-captions") {
      return route.fulfill({ json: { status: "compatible", language: "fr", anchored: true } });
    }
    const item = fixtures.find(c => c.id === request.id);
    if (!item) return route.continue();
    await route.fulfill({ json: { channel: { id: item.id, name: item.name, adapter: "hls", directAvailable: true, configured: true } } });
  });
  // Keep this state regression independent of external IPTV/CDNs.
  await page.route("**/api/video/channels/*?view=mobile", route => route.fulfill({ status: 409 }));
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("libraryInitialized")) {
      sessionStorage.setItem("libraryInitialized", "1");
      localStorage.setItem("livegrid-mobile-favorites-v1", "[]");
    }
  });
  const login = await page.request.post("/api/auth/login", { data: { username, password } });
  expect(login.ok()).toBe(true);
  await page.goto("/mobile");
  await expect(page).toHaveURL(url => url.pathname === "/mobile");
  const nav = page.getByRole("navigation", { name: "Navigation LiveGrid" });
  await nav.getByRole("button", { name: "Chaînes", exact: true }).click();
  await page.getByLabel("Pays", { exact: true }).selectOption("CA");
  await page.getByRole("button", { name: "Aperçu de Test Canada" }).click();
  const preview = page.getByRole("dialog", { name: "Aperçu · Test Canada" });
  await preview.getByRole("button", { name: "Vérifier pour le résumé IA" }).click();
  await expect(preview.getByText("Sous-titres séparés lisibles", { exact: true })).toBeVisible();
  await expect(preview.locator("video")).toHaveCount(0);
  await preview.getByRole("button", { name: "Lancer l’aperçu vidéo" }).click();
  await expect(preview.getByLabel("Flux vidéo Test Canada")).toHaveJSProperty("muted", true);
  await preview.getByRole("button", { name: "Fermer le panneau" }).click();
  await expect(page.locator("video")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ajouter Test Canada à Direct" })).toBeVisible();
  await page.getByRole("button", { name: "Aperçu de Test Canada" }).click();
  await preview.getByRole("button", { name: "Lancer l’aperçu vidéo" }).click();
  await preview.getByRole("button", { name: "Ajouter à Direct" }).click();
  await expect(page.getByRole("button", { name: "Retirer Test Canada de Direct" })).toBeVisible();
  await page.getByLabel("Pays", { exact: true }).selectOption("FR");
  await page.getByLabel("Recherche", { exact: true }).fill("France");
  await page.getByRole("button", { name: "Ajouter Test France à Direct" }).click();
  await page.getByRole("button", { name: "Ma sélection" }).click();
  await expect(page.getByRole("button", { name: "Retirer Test France de Direct" })).toBeVisible();
  await nav.getByRole("button", { name: "Direct" }).click();
  await page.getByRole("button", { name: "Catalogue" }).click();
  await page.getByRole("button", { name: "Test Canada", exact: true }).click();
  const canada = page.getByLabel("Flux vidéo Test Canada");
  await expect(canada).toHaveJSProperty("muted", true);
  await page.getByRole("button", { name: "Activer le son" }).click();
  await expect(canada).toHaveJSProperty("muted", false);
  await canada.evaluate(el => el.setAttribute("data-original-player", "yes"));
  await page.getByRole("button", { name: "Chaîne suivante" }).click();
  const france = page.getByLabel("Flux vidéo Test France");
  await expect(france).toHaveAttribute("data-original-player", "yes");
  await expect(france).toHaveJSProperty("muted", false);
  await page.getByRole("button", { name: "Couper le son" }).click();
  await page.getByRole("button", { name: "Chaîne précédente" }).click();
  await expect(canada).toHaveJSProperty("muted", true);
  await page.getByRole("button", { name: "2 flux" }).click();
  await page.getByRole("button", { name: "Activer le son" }).click();
  await page.getByRole("button", { name: "Case 2 : Test France" }).click();
  await expect(canada).toHaveJSProperty("muted", true);
  await expect(france).toHaveJSProperty("muted", false);
  await page.reload();
  await nav.getByRole("button", { name: "Chaînes", exact: true }).click();
  await page.getByRole("button", { name: "Ma sélection" }).click();
  await expect(page.getByRole("button", { name: "Retirer Test France de Direct" })).toBeVisible();
  await page.getByRole("button", { name: "Retirer Test France de Direct" }).click();
  await expect(page.getByRole("button", { name: "Retirer Test France de Direct" })).toHaveCount(0);
  await page.getByRole("button", { name: "Catalogue", exact: true }).click();
  await expect(page.getByRole("button", { name: "Ajouter Test France à Direct" })).toBeVisible();
  await nav.getByRole("button", { name: "Direct" }).click();
  await expect(page.getByLabel("Flux vidéo Test France")).toHaveCount(0);
  await page.getByRole("button", { name: "Catalogue" }).click();
  await expect(page.getByRole("button", { name: "Test France", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Test Canada", exact: true })).toBeVisible();
});

test("mobile multiview fits full video frames with two-pixel gaps in both orientations", async ({ page }) => {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  test.skip(!username || !password, "Requires a local test account");
  const login = await page.request.post("/api/auth/login", { data: { username, password } });
  expect(login.ok()).toBe(true);
  await page.goto("/mobile");
  const mosaic = page.locator("[data-mobile-mosaic]");
  for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 568 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(viewport);
    for (const n of [2, 3, 4]) {
      await page.getByRole("button", { name: `${n} flux`, exact: true }).click();
      await expect(mosaic.locator("[data-slot]")).toHaveCount(n);
      const layout = await mosaic.evaluate(el => {
        const measure = (node: Element) => {
          const { x, y, width, height, right, bottom } = node.getBoundingClientRect();
          return { x, y, width, height, right, bottom };
        };
        return {
          mosaic: measure(el), stage: measure(el.parentElement!),
          gap: getComputedStyle(el).gap,
          tiles: Array.from(el.querySelectorAll("[data-slot]")).map(measure),
          fits: Array.from(el.querySelectorAll("video")).map(v => getComputedStyle(v).objectFit),
        };
      });
      expect(layout.gap).toBe("2px");
      expect(layout.mosaic.bottom).toBeLessThanOrEqual(layout.stage.bottom + 1);
      expect(layout.mosaic.right).toBeLessThanOrEqual(layout.stage.right + 1);
      expect(layout.tiles.every(t => Math.abs(t.width / t.height - 16 / 9) < .065)).toBe(true);
      expect(layout.fits.every(fit => fit === "contain")).toBe(true);
      if (viewport.width > viewport.height) {
        expect(layout.tiles[1].x - layout.tiles[0].right).toBeCloseTo(2, 0);
      } else {
        expect(layout.tiles[1].y - layout.tiles[0].bottom).toBeCloseTo(2, 0);
      }
      await expect(page.getByRole("button", { name: "Réglages de lecture" })).toBeInViewport();
    }
  }
});
