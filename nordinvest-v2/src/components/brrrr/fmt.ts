/* Danish number formatting for the BRRRR pages. */
export const kr = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? "–" : `${Math.round(n).toLocaleString("da-DK")} kr`);
export const krMd = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? "–" : `${Math.round(n).toLocaleString("da-DK")} kr/md.`);
export const signed = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(Math.round(n)).toLocaleString("da-DK")} kr`;
export const mio = (n: number) => `${(n / 1_000_000).toLocaleString("da-DK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} mio. kr`;
/** An estimate range, rounded so it does not look more precise than it is. */
export const range = (lo: number, hi: number) => {
  const top = Math.max(Math.abs(lo), Math.abs(hi));
  if (top >= 1_000_000) {
    const d = Math.abs(hi - lo) >= 200_000 ? 1 : 2;
    const f = (n: number) => (n / 1_000_000).toLocaleString("da-DK", { minimumFractionDigits: d, maximumFractionDigits: d });
    return `${f(lo)}–${f(hi)} mio. kr`;
  }
  const step = top < 20_000 ? 100 : top < 100_000 ? 1_000 : 5_000;
  const r = (n: number) => (Math.round(n / step) * step).toLocaleString("da-DK");
  return `${r(lo)}–${r(hi)} kr`;
};
export const pct = (n: number, d = 1) => `${n.toLocaleString("da-DK", { maximumFractionDigits: d })} %`;
export const m2 = (n: number | null | undefined) => (n == null ? "–" : `${n.toLocaleString("da-DK", { maximumFractionDigits: 1 })} m²`);
export const date = (iso: string) => new Date(iso).toLocaleDateString("da-DK", { day: "numeric", month: "short", year: "numeric" });
/** A single estimate (not a booked amount): "ca." and rounded to 1.000 / 5.000 kr. */
export const approx = (n: number, sign = false) => {
  const step = Math.abs(n) < 100_000 ? 1_000 : 5_000;
  const v = Math.round(n / step) * step;
  return `ca. ${sign ? (v >= 0 ? "+" : "−") : ""}${Math.abs(v).toLocaleString("da-DK")} kr`;
};
