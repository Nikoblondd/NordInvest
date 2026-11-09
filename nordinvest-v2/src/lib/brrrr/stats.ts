/* Small, pure statistics helpers used by every BRRRR calculation. */

export type Weighted = { v: number; w: number };

/** Weighted quantile (q in 0..1) with linear interpolation on the cumulative weight midpoints. */
export function wQuantile(items: Weighted[], q: number): number {
  const xs = items.filter((x) => Number.isFinite(x.v) && x.w > 0).sort((a, b) => a.v - b.v);
  if (!xs.length) return NaN;
  if (xs.length === 1) return xs[0].v;
  const total = xs.reduce((s, x) => s + x.w, 0);
  let acc = 0;
  const pos = xs.map((x) => { const p = (acc + x.w / 2) / total; acc += x.w; return p; });
  if (q <= pos[0]) return xs[0].v;
  if (q >= pos[pos.length - 1]) return xs[xs.length - 1].v;
  for (let i = 1; i < xs.length; i++) {
    if (q <= pos[i]) {
      const t = (q - pos[i - 1]) / (pos[i] - pos[i - 1]);
      return xs[i - 1].v + t * (xs[i].v - xs[i - 1].v);
    }
  }
  return xs[xs.length - 1].v;
}

export const median = (xs: number[]) => wQuantile(xs.map((v) => ({ v, w: 1 })), 0.5);

/** Median absolute deviation, scaled to be comparable with a standard deviation. */
export function mad(xs: number[]): number {
  if (!xs.length) return NaN;
  const m = median(xs);
  return 1.4826 * median(xs.map((x) => Math.abs(x - m)));
}

/** Kish effective sample size: how many equally weighted observations the weights are worth. */
export function effectiveN(ws: number[]): number {
  const s = ws.reduce((a, b) => a + b, 0);
  const s2 = ws.reduce((a, b) => a + b * b, 0);
  return s2 > 0 ? (s * s) / s2 : 0;
}

/** Great-circle distance in km. */
export function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Round to a sensible money step: 5.000 kr under 2 mio., else 10.000 kr. */
export function roundKr(x: number): number {
  if (!Number.isFinite(x)) return x;
  const step = Math.abs(x) < 2_000_000 ? 5_000 : 10_000;
  return Math.round(x / step) * step;
}

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
