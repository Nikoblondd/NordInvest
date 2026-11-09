/* Danish number formatting for the BRRRR pages. */
export const kr = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? "–" : `${Math.round(n).toLocaleString("da-DK")} kr`);
export const krMd = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? "–" : `${Math.round(n).toLocaleString("da-DK")} kr/md.`);
export const signed = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(Math.round(n)).toLocaleString("da-DK")} kr`;
export const mio = (n: number) => `${(n / 1_000_000).toLocaleString("da-DK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} mio. kr`;
export const range = (lo: number, hi: number) => (Math.max(lo, hi) >= 1_000_000 ? `${(lo / 1_000_000).toLocaleString("da-DK", { maximumFractionDigits: 2 })}–${(hi / 1_000_000).toLocaleString("da-DK", { maximumFractionDigits: 2 })} mio. kr` : `${Math.round(lo).toLocaleString("da-DK")}–${Math.round(hi).toLocaleString("da-DK")} kr`);
export const pct = (n: number, d = 1) => `${n.toLocaleString("da-DK", { maximumFractionDigits: d })} %`;
export const m2 = (n: number | null | undefined) => (n == null ? "–" : `${n.toLocaleString("da-DK", { maximumFractionDigits: 1 })} m²`);
export const date = (iso: string) => new Date(iso).toLocaleDateString("da-DK", { day: "numeric", month: "short", year: "numeric" });
