import { expect, test } from "@playwright/test";

test("private bulletin preview filters by outcome, includes context, and can be heard without a network voice", async ({ page }) => {
  const { ADMIN_USERNAME: username, ADMIN_PASSWORD: password } = process.env;
  test.skip(!username || !password, "Requires local authenticated preview");
  await page.addInitScript(() => {
    const log: string[] = [];
    Object.defineProperty(window, "briefingSpeechLog", { value: log });
    Object.defineProperty(window, "speechSynthesis", { value: {
      getVoices: () => [{ lang: "fr-FR", localService: false }, { lang: "fr-CA", localService: true }],
      speak: (speech: SpeechSynthesisUtterance) => log.push(speech.text),
      cancel: () => log.push("cancel"),
    } });
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class { constructor(readonly text: string) {} } });
  });
  await page.setViewportSize({ width: 320, height: 820 });
  await page.goto("/mobile?prototype=bulletin");
  await expect(page).toHaveURL(url => url.pathname === "/admin/login" &&
    url.searchParams.get("next") === "/mobile?prototype=bulletin");
  await page.getByLabel("Nom d’utilisateur").fill(username!);
  await page.getByLabel("Mot de passe").fill(password!);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(url => url.pathname === "/mobile" && url.searchParams.get("prototype") === "bulletin");
  const brief = page.getByRole("region", { name: "Qu’est-ce que j’ai manqué?" });
  const toggle = brief.getByRole("button", { name: /Qu’est-ce que j’ai manqué/ });
  const filters = brief.getByRole("group", { name: "Type de bulletin" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(brief.getByText(/Démo · L’essentiel/)).toBeVisible();
  await expect(filters).toBeHidden();
  await expect(page.getByRole("heading", { name: "Les plus récentes" })).toBeVisible();
  await brief.getByRole("button", { name: "Écouter le bulletin" }).click();
  await expect(brief.getByRole("status")).toContainText("1/4");
  await brief.getByRole("button", { name: "Arrêter le bulletin" }).click();
  await page.evaluate(() => { (window as unknown as { briefingSpeechLog: string[] }).briefingSpeechLog.length = 0; });
  await toggle.click();
  await expect(filters).toBeVisible();
  await expect(brief.getByText("Un détour de plus sur la route du retour.")).toBeVisible();
  await brief.getByRole("button", { name: "Bonnes nouvelles", exact: true }).click();
  await expect(brief.getByText("Un détour de plus sur la route du retour.")).toHaveCount(0);
  await expect(brief.getByText("Une nouvelle piste cyclable est à l’étude.")).toHaveCount(0);
  await brief.getByLabel("Période du bulletin").selectOption("12");
  await expect(brief.getByText("La bibliothèque rouvre le dimanche.")).toHaveCount(0);
  await brief.getByText("Le train reprend du service.").click();
  const sources = brief.locator("details[open]").getByRole("list", { name: "Sources simulées" });
  await expect(sources.getByText(/Direct · Télé régionale/)).toBeVisible();
  await expect(sources.getByText(/Article · Journal local/)).toBeVisible();
  await brief.getByRole("button", { name: "Écouter le bulletin" }).click();
  await expect(brief.getByRole("status")).toContainText("1/2");
  await brief.getByRole("button", { name: "Suivant" }).click();
  await expect(brief.getByRole("status")).toContainText("2/2");
  await brief.getByRole("button", { name: "Arrêter le bulletin" }).click();
  const played = await page.evaluate(() => (window as unknown as { briefingSpeechLog: string[] }).briefingSpeechLog);
  expect(played).toEqual([expect.stringContaining("Le train reprend"), "cancel", expect.stringContaining("Moins d’attente"), "cancel"]);
  expect(await page.locator("main").evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  if (process.env.BRIEF_SCREENSHOT) {
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
    await page.setViewportSize({ width: 390, height: 844 });
    await brief.getByText("Le train reprend du service.").click();
    await page.screenshot({ path: process.env.BRIEF_SCREENSHOT + "-ouvert.png" });
    await toggle.click();
    await page.screenshot({ path: process.env.BRIEF_SCREENSHOT + "-compact.png" });
  }
  await page.reload();
  await expect(brief.getByText(/Démo · Bonnes nouvelles/)).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(brief.getByRole("button", { name: "Bonnes nouvelles", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/mobile");
  await page.getByRole("button", { name: "Actualités" }).click();
  await expect(brief).toHaveCount(0);
});
