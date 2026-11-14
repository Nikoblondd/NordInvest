/*
 * Floor plan addresses as brokers publish them are not always usable as they stand:
 * EDC's only resolve with a size in the file name, and structured data sometimes
 * hands over a bare site address. One place to clean them, for old and new projects.
 */
export function planImageUrl(u: string | null | undefined): string | null {
  if (!u) return null;
  if (u.startsWith("/")) return u;
  let url: URL;
  try { url = new URL(u); } catch { return null; }
  if (!/^https?:$/.test(url.protocol) || url.pathname.length < 2 || /(^|\.)schema\.org$/.test(url.hostname)) return null;
  if (url.hostname === "billeder.edc.dk" && !/_Size\d+x\d+\.\w+$/.test(url.pathname)) url.pathname = url.pathname.replace(/\.(jpe?g|png|webp)$/i, "_Size3000x2000.$1");
  return url.toString();
}
