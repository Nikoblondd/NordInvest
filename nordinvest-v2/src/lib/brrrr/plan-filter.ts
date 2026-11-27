/*
 * Which of a listing's "floor plans" are drawings the member can work on. Broker pages mix in
 * dead links, the same picture twice and 3D renders. A 2D plan is almost all white paper and
 * black lines; a 3D render or a photo is full of mid-tones. Measured on a 64 px thumbnail.
 * Server only. Without sharp every image that loads is kept, so nothing is ever lost.
 */
import { planImageUrl } from "./plan-image";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36";

/** The part of the picture with the drawing on it, as shares of width and height: x, y, w, h. */
export type Crop = [number, number, number, number];
type Checked = { url: string; flat: boolean | null; key: string; crop: Crop | null };

async function inspect(raw: string): Promise<Checked | null> {
  const url = planImageUrl(raw);
  if (!url) return null;
  const r = await fetch(url, { headers: { "user-agent": UA, accept: "image/*" }, signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!r?.ok || !(r.headers.get("content-type") ?? "").startsWith("image/")) return null;
  const bytes = Buffer.from(await r.arrayBuffer());
  if (bytes.length < 2000) return null;
  try {
    const sharp = (await import("sharp")).default;
    const { data, info } = await sharp(bytes).flatten({ background: "#fff" }).resize(64, 64, { fit: "inside" }).raw().toBuffer({ resolveWithObject: true });
    let n = 0, mid = 0, colour = 0;
    const tones: number[] = [];
    for (let i = 0; i < data.length; i += info.channels) {
      const R = data[i], G = data[i + 1], B = data[i + 2];
      const l = (R + G + B) / 3;
      n++;
      if (l > 70 && l < 225) mid++;
      if (Math.max(R, G, B) - Math.min(R, G, B) > 40) colour++;
      tones.push(l >> 4);
    }
    // 2D plans: under ~12 % mid-tones (Kyndbyvej: 4–6 %), 3D renders ~21 %, photos far more.
    return { url, flat: mid / n < 0.12 && colour / n < 0.06, key: `${info.width}x${info.height}:${tones.join("")}`, crop: await cropOfBytes(bytes) };
  } catch {
    return { url, flat: null, key: url, crop: null };
  }
}

function cropOf(x0: number, y0: number, x1: number, y1: number, W: number, H: number): Crop | null {
  if (x1 < x0 || y1 < y0) return null;
  const m = Math.round(Math.max(W, H) * 0.04); // a little paper around the drawing
  const a = Math.max(0, x0 - m) / W, b = Math.max(0, y0 - m) / H, c = Math.min(W, x1 + 1 + m) / W, d = Math.min(H, y1 + 1 + m) / H;
  // Not worth it when the drawing already fills the picture, or when it is a speck.
  if ((c - a) * (d - b) > 0.85 || c - a < 0.1 || d - b < 0.1) return null;
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return [r(a), r(b), r(c - a), r(d - b)];
}

/** The crop of one picture the member uploaded (bytes already in hand). */
export async function cropOfBytes(bytes: Buffer): Promise<Crop | null> {
  try {
    const sharp = (await import("sharp")).default;
    // 240 px; thin lines blur to light grey, so anything clearly off-white counts as ink.
    const { data, info } = await sharp(bytes).flatten({ background: "#fff" }).greyscale().resize(240, 240, { fit: "inside" }).raw().toBuffer({ resolveWithObject: true });
    let x0 = info.width, y0 = info.height, x1 = -1, y1 = -1;
    for (let i = 0; i < data.length; i += info.channels) {
      // Ink only (lines and text): paper and light watermarks do not count.
      if (data[i] >= 232) continue;
      const px = (i / info.channels) % info.width, py = Math.floor(i / info.channels / info.width);
      // Portal logos sit in the bottom-right corner (Boligsiden, home): never part of the drawing.
      if (px > info.width * 0.72 && py > info.height * 0.88) continue;
      x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py);
    }
    return cropOf(x0, y0, x1, y1, info.width, info.height);
  } catch { return null; }
}

/** The usable plans with their crops, 2D drawings only when there are any; never more than 6. */
export async function checkPlans(urls: string[]): Promise<{ urls: string[]; crops: Record<string, Crop> }> {
  const got = (await Promise.all(urls.slice(0, 10).map(inspect))).filter((x): x is Checked => !!x);
  const seen = new Set<string>();
  const unique = got.filter((x) => (seen.has(x.key) ? false : (seen.add(x.key), true)));
  const flat = unique.filter((x) => x.flat === true);
  const use = (flat.length ? flat : unique).slice(0, 6);
  return { urls: use.map((x) => x.url), crops: Object.fromEntries(use.filter((x) => x.crop).map((x) => [x.url, x.crop as Crop])) };
}

export async function usablePlans(urls: string[]): Promise<string[]> {
  return (await checkPlans(urls)).urls;
}
