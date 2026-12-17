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
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/mobile");
    if (page.url().includes("/admin/login")) {
      await page.getByLabel("Nom d’utilisateur").fill(username!);
      await page.getByLabel("Mot de passe").fill(password!);
      await page.getByRole("button", { name: "Se connecter" }).click();
    }
    await expect(page).toHaveURL(/\/mobile$/);
    const nav = page.getByRole("navigation", { name: "Navigation LiveGrid" });
    await nav.getByRole("button", { name: "Actualités" }).click();
    await expect(page.getByRole("heading", { name: "Actualités", exact: true })).toBeVisible();
    await expect(page.locator("video")).toHaveCount(0);
    await nav.getByRole("button", { name: "Écrans" }).click();
    await expect(page.getByRole("heading", { name: "Écrans de la maison" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Ski Garceau", exact: true })).toBeVisible();
    await nav.getByRole("button", { name: "Direct" }).click();
    await expect(page.getByRole("button", { name: "Catalogue" })).toBeVisible();
    await page.getByRole("button", { name: "4 flux", exact: true }).click();
    await expect(page.getByRole("button", { name: /^Case [1-4] :/ })).toHaveCount(4);
    await page.getByLabel("Sous-titres").selectOption("off");
    await expect(page.getByLabel("Sous-titres")).toHaveValue("off");
    await page.getByRole("button", { name: "1 flux", exact: true }).click();
    await expect(page.getByRole("button", { name: /^Case [1-4] :/ })).toHaveCount(0);
    expect(await page.locator("main").evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await page.goto("/remote");
    await expect(page).toHaveURL(/\/mobile\?vue=ecrans$/);
    await expect(nav.getByRole("button", { name: "Écrans" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("button", { name: "Ski Garceau", exact: true })).toBeVisible();
  }
});
