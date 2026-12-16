import { expect, test } from "@playwright/test";

test("the TV views retain headlines and markets at common display sizes", async ({ page }) => {
  for (const [url, width, height] of [
    ["/", 3840, 2160],
    ["/", 1920, 1080],
    ["/", 1366, 768],
    ["/chalet", 1280, 720],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "LiveGrid" })).toBeVisible();
    const header = page.locator(".nr-header");
    await expect(header.locator("svg.nr-mark")).toBeVisible();
    const geometry = await header.evaluate(el => {
      const outer = el.getBoundingClientRect();
      const brand = el.querySelector(".nr-brand-name")!.getBoundingClientRect();
      const clock = el.querySelector(".nr-clock")!.getBoundingClientRect();
      return { fits: brand.right < clock.left && brand.top >= outer.top && clock.right <= outer.right + 1 };
    });
    expect(geometry.fits).toBe(true);
    const rail = page.locator(".nr-right-rail");
    const ticker = page.locator(".nr-ticker");
    await expect(rail).toBeVisible();
    await expect(ticker).toBeVisible();
    expect((await ticker.boundingBox())!.y).toBeGreaterThan((await rail.boundingBox())!.y);
    expect(await page.locator(".nr-board").evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
});

test("from the iPhone remote, change the shared view and restore it", async ({ page }) => {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  test.skip(!username || !password, "Requires a local test account");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/remote");
  await page.getByLabel("Nom d’utilisateur").fill(username!);
  await page.getByLabel("Mot de passe").fill(password!);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.locator(".remote-header svg.lg-remote-mark")).toBeVisible();
  const ski = page.getByRole("button", { name: "Ski Garceau", exact: true });
  const board = page.getByRole("button", { name: "Tableau de bord", exact: true });
  await expect(board).toHaveAttribute("aria-pressed", "true");
  expect((await ski.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.locator(".remote-shell").evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  const display = await page.context().newPage();
  await display.route("https://**/*", route => route.abort());
  await display.goto("/chalet", { waitUntil: "domcontentloaded" });
  try {
    await page.bringToFront();
    await ski.click();
    await expect(ski).toHaveAttribute("aria-pressed", "true");
    await display.bringToFront();
    await expect(display.getByRole("heading", { name: "Ski Garceau" })).toBeVisible();
  } finally {
    await page.bringToFront();
    await board.click();
    await expect(board).toHaveAttribute("aria-pressed", "true");
    await display.bringToFront();
    await expect(display.getByRole("heading", { name: "LiveGrid" })).toBeVisible();
    await display.close();
  }
});
