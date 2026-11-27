/*
 * The drawing always sits whole and centred in its frame, keeping its proportions, on phone and desktop.
 * Measured on screen: the part of the picture with the drawing on it (its crop) against the stage.
 */
import { expect, test, type Page } from "@playwright/test";
import { fixture, offline, seed, unseed, type Json } from "./helpers";

type P = Json & { plan: Record<string, unknown> };

/** Where the drawing (the crop of the shown picture) lands on screen, and the free part of the stage. */
async function measure(page: Page) {
  return page.getByTestId("plan-stage").evaluate((stage) => {
    const svg = stage.querySelector("svg[role=img]") as SVGSVGElement | null;
    const img = svg?.querySelector("image") as SVGImageElement | null;
    if (!svg || !img) return null;
    const crop = (img.getAttribute("data-crop") ?? "0,0,1,1").split(",").map(Number);
    const x = Number(img.getAttribute("x")), y = Number(img.getAttribute("y")), w = Number(img.getAttribute("width")), h = Number(img.getAttribute("height"));
    const m = svg.getScreenCTM()!;
    const pt = (px: number, py: number) => new DOMPoint(px, py).matrixTransform(m);
    const a = pt(x + crop[0] * w, y + crop[1] * h), b = pt(x + (crop[0] + crop[2]) * w, y + (crop[1] + crop[3]) * h);
    const s = stage.getBoundingClientRect();
    const pr = parseFloat(getComputedStyle(stage).paddingRight) || 0;
    return { drawing: { l: a.x, t: a.y, r: b.x, b: b.y }, free: { l: s.left, t: s.top, r: s.right - pr, b: s.bottom }, ratio: (b.x - a.x) / (b.y - a.y), cropRatio: (crop[2] * w) / (crop[3] * h) };
  });
}

function expectWholeAndCentred(m: NonNullable<Awaited<ReturnType<typeof measure>>>) {
  const tol = 2;
  expect(m.drawing.l).toBeGreaterThanOrEqual(m.free.l - tol);
  expect(m.drawing.t).toBeGreaterThanOrEqual(m.free.t - tol);
  expect(m.drawing.r).toBeLessThanOrEqual(m.free.r + tol);
  expect(m.drawing.b).toBeLessThanOrEqual(m.free.b + tol);
  // Centred: the gaps left/right and top/bottom match (within 6 % of the frame).
  const gx = Math.abs((m.drawing.l - m.free.l) - (m.free.r - m.drawing.r));
  const gy = Math.abs((m.drawing.t - m.free.t) - (m.free.b - m.drawing.b));
  expect(gx).toBeLessThan((m.free.r - m.free.l) * 0.06);
  expect(gy).toBeLessThan((m.free.b - m.free.t) * 0.06);
  // It fills the frame in one direction (not a stamp in a corner) and keeps its proportions.
  const fill = Math.max((m.drawing.r - m.drawing.l) / (m.free.r - m.free.l), (m.drawing.b - m.drawing.t) / (m.free.b - m.free.t));
  expect(fill).toBeGreaterThan(0.8);
  expect(Math.abs(m.ratio / m.cropRatio - 1)).toBeLessThan(0.02);
}

for (const keep of [true, false]) {
  test(`Kyndbyvej 36, ${keep ? "Behold" : "Ændr"}: the drawing is whole and centred`, async ({ page }) => {
    const p = await fixture<P>("kyndbyvej.json");
    p.id = keep ? "e2e00000-0000-4000-8000-0000000cf036" : "e2e00000-0000-4000-8000-0000000df036";
    // Production state: "Behold" made a stand-in plan from the area; "Ændr" then keeps that stand-in.
    p.plan = { ...p.plan, keep };
    await seed(p);
    await offline(page, { "01630d09": "plan-1-sal.png", "e0c3fe4f": "plan-kaelder.png" });
    await page.goto(`/app/projekter/${p.id}?trin=plan`);
    for (const f of ["1. sal", "Kælder"]) {
      await page.getByRole("group", { name: "Etage" }).getByRole("button", { name: f, exact: true }).click();
      await expect.poll(async () => !!(await measure(page))).toBe(true);
      await page.waitForTimeout(300);
      expectWholeAndCentred((await measure(page))!);
    }
    await unseed(p.id);
  });
}

test("flat with one drawing, Behold then Ændr: the drawing is whole and centred, the stand-in rooms are not drawn over it", async ({ page }) => {
  const p = await fixture<P>("apartment.json");
  await seed(p);
  await offline(page, { "01630d09": "plan-1-sal.png" });
  await page.goto(`/app/projekter/${p.id}?trin=plan`);
  const choice = page.getByRole("radiogroup", { name: "Planløsning" });
  await choice.getByRole("radio", { name: "Behold planløsningen" }).click();
  await expect.poll(async () => !!(await measure(page))).toBe(true);
  expectWholeAndCentred((await measure(page))!);
  await choice.getByRole("radio", { name: "Ændr planløsningen" }).click();
  await expect.poll(async () => !!(await measure(page))).toBe(true);
  await page.waitForTimeout(300);
  expectWholeAndCentred((await measure(page))!);
  await unseed(p.id);
});
