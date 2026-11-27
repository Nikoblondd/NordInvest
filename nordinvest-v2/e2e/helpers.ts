/*
 * Test helpers: put a project straight into the local test store, serve every outside image from
 * fixtures, and answer every AI route with a fixed reply (no real Claude or Higgsfield calls).
 */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page, Route } from "@playwright/test";

const STORE = join(tmpdir(), "ni-dev-store");
const FIX = join(__dirname, "fixtures");

export type Json = Record<string, unknown> & { id: string };

export async function fixture<T = Json>(name: string): Promise<T> {
  return JSON.parse(await readFile(join(FIX, name), "utf8")) as T;
}

/** Write a project into the local store (what the server reads in NI_DEV_LOCAL mode). */
export async function seed(p: Json) {
  await mkdir(join(STORE, "projects"), { recursive: true });
  await writeFile(join(STORE, "projects", `${p.id}.json`), JSON.stringify(p));
}

export async function stored<T = Json>(id: string): Promise<T> {
  return JSON.parse(await readFile(join(STORE, "projects", `${id}.json`), "utf8")) as T;
}

export async function unseed(id: string) {
  await rm(join(STORE, "projects", `${id}.json`), { force: true });
}

const png = (f: string) => async (route: Route) => route.fulfill({ status: 200, contentType: f.endsWith(".png") ? "image/png" : "image/jpeg", body: await readFile(join(FIX, f)) });

/**
 * Outside images: drawings by name (the url's last path part contains the key), every other
 * picture is a plain photo. AI routes answer with `ai` or a refusal, so nothing paid is called.
 */
export async function offline(page: Page, drawings: Record<string, string>, ai: { plan?: unknown } = {}) {
  await page.route(/^https:\/\/(images\.boligsiden\.dk|billeder\.edc\.dk|[^/]*\.home\.dk|[^/]*cdn[^/]*)\//, async (route) => {
    const url = route.request().url();
    const hit = Object.entries(drawings).find(([k]) => url.includes(k));
    return png(hit ? hit[1] : "photo.jpg")(route);
  });
  await page.route(/\/api\/projekter\/[^/]+\/plantegning(\?.*)?$/, async (route) => {
    if (route.request().method() === "POST") {
      return ai.plan ? route.fulfill({ json: ai.plan }) : route.fulfill({ status: 502, json: { ok: false, error: "Plantegningen kunne ikke læses. Tegn rummene selv." } });
    }
    return route.continue();
  });
  for (const r of ["arkitekt", "visualisering"]) {
    await page.route(new RegExp(`/api/projekter/[^/]+/${r}`), (route) => route.fulfill({ status: 503, json: { ok: false, error: "Ikke i test." } }));
  }
}
