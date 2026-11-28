"use client";

/**
 * Shrink a picture in the browser before upload: longest side at most 1600 px,
 * WebP (JPEG where WebP is missing), white behind transparent PNGs. A phone
 * photo of 4 MB ends at a few hundred KB, which keeps storage small.
 */
export async function compress(file: Blob): Promise<{ blob: Blob; aspect: number } | null> {
  const url = URL.createObjectURL(file);
  try {
    const im = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    if (!im.naturalWidth || !im.naturalHeight) return null;
    for (const [max, q] of [[1600, 0.82], [1200, 0.7]] as const) {
      const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      const g = c.getContext("2d");
      if (!g) return null;
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(im, 0, 0, c.width, c.height);
      let blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/webp", q));
      if (!blob || blob.type !== "image/webp") blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", q));
      if (blob && blob.size <= 1_400_000) return { blob, aspect: c.height / c.width };
    }
    return null;
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}

