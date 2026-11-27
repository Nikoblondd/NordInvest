/*
 * Kyndbyvej 36 (edc.dk 36011358): two broker drawings, labelled "1. sal" and "Kælder", and no
 * drawing of the ground floor. Each floor must show its own drawing and nothing else.
 */
import { expect, test, type Page } from "@playwright/test";
import { fixture, offline, seed, stored, unseed, type Json } from "./helpers";

type P = Json & { listing: { floorPlanImages: string[] }; plan: Record<string, unknown> };
const SAL_KEY = "01630d09", KLD_KEY = "e0c3fe4f";

async function open(page: Page, p: P) {
  await seed(p);
  await offline(page, { [SAL_KEY]: "plan-1-sal.png", [KLD_KEY]: "plan-kaelder.png" });
  await page.goto(`/app/projekter/${p.id}?trin=plan`);
  await expect(page.getByRole("radiogroup", { name: "Planløsning" })).toBeVisible();
}
const stage = (page: Page) => page.getByTestId("plan-stage");
const floorBtn = (page: Page, name: string) => page.getByRole("group", { name: "Etage" }).getByRole("button", { name, exact: true });
/** The drawing shown on the stage, by its url key (or null for none). */
async function shownDrawing(page: Page) {
  const hrefs = await stage(page).locator("image").evaluateAll((els) => els.map((e) => e.getAttribute("href") ?? ""));
  const real = hrefs.filter((h) => h && h !== "data:,");
  return real.length ? (real[0].includes(SAL_KEY) ? "1. sal" : real[0].includes(KLD_KEY) ? "Kælder" : real[0]) : null;
}

test.describe("Kyndbyvej 36: drawing per floor", () => {
  test("drawing the rooms (Ændr): every floor shows its own drawing, the ground floor shows none", async ({ page }) => {
    const p = await fixture<P>("kyndbyvej.json");
    p.id = "e2e00000-0000-4000-8000-0000000ae036";
    p.plan = { ...p.plan, keep: false, before: null, after: null, imageUrl: null, floorImages: undefined };
    await open(page, p);

    await floorBtn(page, "Stueplan").click();
    await expect.poll(() => shownDrawing(page)).toBeNull();
    await expect(stage(page)).toContainText("Annoncen har ingen tegning af stueplanen");

    await floorBtn(page, "1. sal").click();
    await expect.poll(() => shownDrawing(page)).toBe("1. sal");
    await floorBtn(page, "Kælder").click();
    await expect.poll(() => shownDrawing(page)).toBe("Kælder");
    await unseed(p.id);
  });

  test("keeping the layout (production data): the kælder drawing is not the ground floor's, switching floors survives a reload", async ({ page }) => {
    const p = await fixture<P>("kyndbyvej.json");
    p.id = "e2e00000-0000-4000-8000-0000000bf036";
    await open(page, p);

    // Opens on 1. sal, the lowest floor above ground with a drawing.
    await expect(floorBtn(page, "1. sal")).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => shownDrawing(page)).toBe("1. sal");
    await floorBtn(page, "Kælder").click();
    await expect.poll(() => shownDrawing(page)).toBe("Kælder");

    await page.waitForTimeout(1500); // autosave runs 900 ms after a change
    await page.reload();
    await expect.poll(() => shownDrawing(page)).toBe("1. sal");
    // Looking at another floor never rewrites which drawing belongs to which floor.
    const after = await stored<P>(p.id);
    expect(after.plan.keep).toBe(true);
    await unseed(p.id);
  });
});

test("flat with one drawing: it is the ground floor's drawing, also after a reload", async ({ page }) => {
  const p = await fixture<P>("apartment.json");
  p.id = "e2e00000-0000-4000-8000-00000000f011";
  await open(page, p);
  // The first save is slow (a slow line): the member reloads while it is still running.
  let held = false;
  await page.route(/\/api\/projekter\/[^/]+$/, async (route) => {
    if (route.request().method() === "PUT" && !held) { held = true; await new Promise((r) => setTimeout(r, 4000)); return route.abort(); }
    return route.continue();
  });
  await page.getByRole("radiogroup", { name: "Planløsning" }).getByRole("radio", { name: "Behold planløsningen" }).click();
  await expect.poll(() => shownDrawing(page)).toBe("1. sal"); // the fixture image; a flat's only drawing
  await expect.poll(() => held).toBe(true);
  await page.reload();
  await page.waitForTimeout(1500);
  await page.reload();
  await expect.poll(() => shownDrawing(page)).toBe("1. sal");
  expect((await stored<P>(p.id)).plan.keep).toBe(true);
  await unseed(p.id);
});

test("home without a floor plan: a clear empty state, and the flow goes on", async ({ page }) => {
  const p = await fixture<P>("no-plan.json");
  p.id = "e2e00000-0000-4000-8000-00000000f012";
  await open(page, p);
  await page.getByRole("radiogroup", { name: "Planløsning" }).getByRole("radio", { name: "Behold planløsningen" }).click();
  await expect(stage(page)).toContainText("Ingen plantegning i annoncen");
  await expect.poll(() => shownDrawing(page)).toBeNull();
  await page.getByRole("button", { name: /Videre til arkitekten/ }).click();
  await expect(page).toHaveURL(/trin=arkitekt/);
  await unseed(p.id);
});
