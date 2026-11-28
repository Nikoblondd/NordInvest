/*
 * The analysis after the architect: rent before and after side by side (never falling for work),
 * Papirer as a button on the project (not a step), and a conclusion that weighs renting out
 * against selling after the renovation.
 */
import { expect, test } from "@playwright/test";
import { fixture, offline, seed, stored, unseed, type Json } from "./helpers";

type P = Json & { selection: { rooms: Record<string, string[]> } };
const kr = (s: string) => Number(s.replace(/[^\d-]/g, ""));

test("rent, papers and the conclusion", async ({ page }) => {
  const p = await fixture<P>("kyndbyvej.json");
  p.id = "e2e00000-0000-4000-8000-0000000f1a01";
  p.selection = { ...p.selection, rooms: { s3: ["koekken"], s4: ["bad"], s1: ["maling"] } };
  await seed(p);
  await offline(page, {});

  // Renovering: the numbers sit in one panel next to the work.
  await page.goto(`/app/projekter/${p.id}?trin=renovering`);
  await page.getByRole("button", { name: "Afvis" }).click({ timeout: 3000 }).catch(() => {});
  const sum = page.getByTestId("reno-summary");
  await expect(sum).toContainText("Renovering i alt");
  await expect(sum).toContainText("Værdi efter renovering");
  await page.screenshot({ path: `e2e/.results/renovering-${test.info().project.name}.png` });

  await page.goto(`/app/projekter/${p.id}?trin=leje`);
  await page.getByRole("button", { name: "Afvis" }).click({ timeout: 3000 }).catch(() => {});
  const cmp = page.getByTestId("rent-compare");
  await expect(cmp).toBeVisible();
  const [before, after] = await cmp.locator(".figure").allTextContents();
  expect(kr(after)).toBeGreaterThan(kr(before));
  await expect(cmp).toContainText("Renoveringen løfter lejen med ca.");

  // Papirer is not a step any more; the header opens it.
  const steps = page.getByRole("navigation", { name: "Trin" });
  await expect(steps.getByRole("button")).toHaveCount(6);
  await expect(steps.getByRole("button", { name: /Papirer/ })).toHaveCount(0);
  await page.getByRole("button", { name: /^Papirer/ }).click();
  await expect(page).toHaveURL(/trin=papirer/);

  await page.getByRole("button", { name: /Konklusion/ }).click();
  const c = page.getByTestId("conclusion");
  await expect(c).toBeVisible();
  await expect(c.getByTestId("way-rent")).toContainText("Behold og lej ud");
  await expect(c.getByTestId("way-flip")).toContainText("Sælg efter renovering");
  await expect(c.getByTestId("way-flip")).toContainText("Gevinst efter skat");
  await c.getByTestId("way-flip").getByText("Se mere").click();
  await expect(c.getByTestId("way-flip")).toContainText("Skat (42 % af avancen, vejledende)");
  await page.screenshot({ path: `e2e/.results/conclusion-${test.info().project.name}.png`, fullPage: true });
  expect((await stored<P>(p.id)).id).toBe(p.id);
  await unseed(p.id);
});
