/*
 * Find boliger: the homes found are shown on the light map, and a dot opens the home's figures.
 * The search answer is fixed by the test; only the map's base tiles come from OpenFreeMap.
 */
import { expect, test } from "@playwright/test";

const deal = (id: string, lat: number, lon: number, road: string) => ({
  id, source: "edc.dk", url: `https://www.edc.dk/x/${id}`, image: null, address: `${road}, 3630 Jægerspris`, road, zip: 3630, city: "Jægerspris",
  price: 1_995_000, monthlyExpense: 2100, area: 112, rooms: 4, yearBuilt: 1962, energyLabel: "D", priceChangePct: null, daysOnMarket: 21, type: "villa", bfe: null,
  lat, lon, estRent: 11_500, score: 71, cashFlow: 1840, capRate: 5.2, grossYield: 6.9, cashOnCash: 7.1,
});

test("the homes found are on the map, and a dot shows the home's figures", async ({ page }) => {
  await page.route(/\/api\/deals\/search/, (route) => route.fulfill({ json: { ok: true, access: "paid", deals: [deal("a1", 55.8463, 11.9876, "Kyndbyvej 36")], meta: { scanned: 1, rentFactor: 1 } } }));
  await page.goto("/app/find");
  await page.getByRole("button", { name: "Afvis" }).click().catch(() => {});
  await page.getByRole("button", { name: "Søg", exact: true }).click();
  await page.getByRole("group", { name: "Visning" }).getByRole("button", { name: "Kort" }).click();

  const map = page.getByTestId("deal-map");
  await expect(map.locator("canvas")).toBeVisible();
  await expect(page.getByText("1 ejendomme på kortet")).toBeVisible();
  // One home: the map centres on it, so its dot is in the middle.
  await page.waitForTimeout(2500);
  // Light app, light map: the base map's background is light.
  await expect(map).toHaveAttribute("data-theme", "light");
  await map.scrollIntoViewIfNeeded();
  const b = (await map.boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  const popup = page.locator(".pm-popup");
  await expect(popup).toContainText("Kyndbyvej 36");
  await expect(popup).toContainText("1.840 kr/md.");
  await expect(popup.getByRole("link", { name: "Fuld analyse" })).toBeVisible();
  await page.screenshot({ path: `e2e/.results/find-map-${test.info().project.name}.png` });
});

test("the old map pages lead to Find boliger", async ({ page }) => {
  for (const old of ["/app/kort", "/app/omraade"]) {
    await page.goto(old);
    await expect(page).toHaveURL(/\/app\/find$/);
  }
});
