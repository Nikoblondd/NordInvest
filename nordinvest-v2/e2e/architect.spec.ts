/*
 * Arkitekt: the page shows real progress while the architect works, then the photos before and
 * after as the main view. Your own photos can be added and used. The architect and the after
 * pictures are fixed replies; the photo upload goes through the real route and local store.
 */
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { fixture, offline, seed, stored, unseed, type Json } from "./helpers";
import { planKey } from "../src/lib/brrrr/design";
import type { Plan } from "../src/lib/brrrr/floorplan";

type P = Json & { listing: { images: string[] }; plan: { before: Plan }; design?: { approved: unknown; visuals: { photoUrl: string; status: string }[] } | null; photos?: { url: string }[]; photoRooms?: Record<string, string> };

function design(p: P) {
  const photo = p.listing.images[0];
  return {
    at: new Date().toISOString(), hash: planKey(p.plan.before), model: "test",
    reading: { openings: [], dropped: [], doorsKnown: false, windowsKnown: false, fixtures: [], labels: [], missing: [],
      photos: [{ url: photo, roomId: "s1", camera: "fra døren mod vinduet", shows: "stuen", confidence: 0.9 }] },
    concept: { expression: "Lyse vægge, egetræsgulv og et roligt køkken.", palette: "Hvid og eg", materials: "Eg, kalk", light: "Dagslys" },
    directions: [{ id: "a", title: "Nye overflader", idea: "Gulve, vægge og lys gøres nye. Ingen vægge flyttes.", quality: "", ops: [], finishes: [], buyerAppeal: "Klar til indflytning.", costWarning: null, figures: [], critique: null, ok: true }],
    ctx: { bbrArea: 98, isFlat: false, estimated: false }, recommendedId: "a", status: "klar", withheld: [], approved: null, visuals: [],
  };
}

async function open(page: Page, p: P) {
  await seed(p);
  await offline(page, {});
  await page.route(/\/api\/projekter\/[^/]+\/visualisering$/, (route) => route.request().method() === "GET"
    ? route.fulfill({ json: { ok: true, higgsfield: "api", reason: null, checker: true } })
    : route.fulfill({ json: { ok: true, visual: { id: "v1", roomId: "s1", photoUrl: "", camera: "", prompt: "", url: "https://images.boligsiden.dk/test/efter.jpg", status: "godkendt", reasons: [], attempts: 1, provider: "test", checkedBy: "test", at: new Date().toISOString() } } }));
  await page.goto(`/app/projekter/${p.id}?trin=arkitekt`);
  await page.getByRole("button", { name: "Afvis" }).click({ timeout: 3000 }).catch(() => {});
}

test("the architect shows its progress, then before and after is the main view", async ({ page }) => {
  const p = await fixture<P>("kyndbyvej.json");
  p.id = "e2e00000-0000-4000-8000-0000000a4c01";
  await open(page, p);
  const stage = page.getByTestId("design-stage");
  // Before it runs: the photos it will read are on the stage.
  await expect(stage.getByRole("img", { name: "Foto af boligen" })).toHaveCount(3);

  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  await page.route(/\/api\/projekter\/[^/]+\/arkitekt\?stream=1$/, async (route) => {
    await held;
    const lines = [
      { t: "photos", urls: p.listing.images, plan: true }, { t: "thinking" },
      { t: "progress", phase: "directions", titles: ["Nye overflader"] }, { t: "checking" }, { t: "done", design: design(p) },
    ];
    await route.fulfill({ status: 200, contentType: "application/x-ndjson", body: lines.map((l) => JSON.stringify(l)).join("\n") + "\n" });
  });
  await page.getByRole("button", { name: "Lav arkitektforslag" }).click();
  const progress = page.getByTestId("arch-progress");
  await expect(progress).toBeVisible();
  await expect(progress.getByRole("progressbar")).toBeVisible();
  await expect(progress).toContainText("Henter fotos og plantegning");
  await expect(progress).toContainText("typisk 2–3 min.");
  release();

  // Done: before/after is the first view, the proposal sits in the panel.
  await expect(page.getByRole("group", { name: "Visning" }).getByRole("button", { name: "Før og efter" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("radiogroup", { name: "Forslag" }).getByRole("radio", { name: /Nye overflader/ })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("complementary", { name: "Forslag" }).getByRole("button", { name: "Godkend forslaget" }).click();

  // The architect tied the first photo to the living room: one click makes the after picture.
  await expect(page.locator("#photo-room")).toHaveValue("s1");
  await page.getByRole("button", { name: "Lav efterbillede" }).click();
  await expect(page.getByTestId("compare")).toBeVisible();
  await expect(page.getByRole("slider", { name: "Træk mellem i dag og efter" })).toBeVisible();
  await page.screenshot({ path: `e2e/.results/architect-${test.info().project.name}.png` });

  await expect.poll(async () => !!(await stored<P>(p.id)).design?.visuals.length, { timeout: 15_000 }).toBe(true);
  const s = await stored<P>(p.id);
  expect(s.design?.approved).toBeTruthy();
  expect(s.design?.visuals.map((v) => [v.photoUrl, v.status])).toEqual([[p.listing.images[0], "godkendt"]]);
  await unseed(p.id);
});

test("no photos in the listing: your own photos are used for before and after", async ({ page }) => {
  const p = await fixture<P>("kyndbyvej.json");
  p.id = "e2e00000-0000-4000-8000-0000000a4c02";
  p.listing.images = [];
  p.design = design(p) as P["design"];
  await open(page, p);
  await page.locator("#own-photos").first().setInputFiles(join(__dirname, "fixtures", "photo.jpg"));
  const thumbs = page.getByRole("group", { name: "Fotos" }).getByRole("button", { name: /^Foto / });
  await expect(thumbs).toHaveCount(1);
  // The stored photo is served back to the member.
  const own = page.getByRole("img", { name: "Rummet i dag" });
  await expect(own).toBeVisible();
  await expect.poll(() => own.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBeGreaterThan(0);

  await page.getByRole("complementary", { name: "Forslag" }).getByRole("button", { name: "Godkend forslaget" }).click();
  await page.locator("#photo-room").selectOption("s3");
  await page.getByRole("button", { name: "Lav efterbillede" }).click();
  await expect(page.getByTestId("compare")).toBeVisible();
  await expect.poll(async () => (await stored<P>(p.id)).design?.visuals.length ?? 0, { timeout: 15_000 }).toBe(1);
  const s = await stored<P>(p.id);
  expect(s.photos).toHaveLength(1);
  expect(s.photoRooms?.[s.photos![0].url]).toBe("s3");
  expect(s.design?.visuals[0].photoUrl).toBe(s.photos![0].url);
  await unseed(p.id);
});
