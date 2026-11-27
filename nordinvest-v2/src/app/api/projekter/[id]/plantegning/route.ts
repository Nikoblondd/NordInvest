import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { getProject, planImagePath } from "@/lib/brrrr/store";
import { readBlob } from "@/lib/app/store";
import { importListing } from "@/lib/brrrr/listing";
import { checkPlans } from "@/lib/brrrr/plan-filter";
import { fetchImageB64 } from "@/lib/vision-images";
import { claudeJson } from "@/lib/brrrr/design-ai";
import { newId, resolveOverlaps, snapLines, ROOM_LABEL, type Plan, type RoomKind } from "@/lib/brrrr/floorplan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 200;

const KINDS = Object.keys(ROOM_LABEL) as RoomKind[];

/**
 * GET: look for the listing's floor plans again (for projects imported before
 * the broker page was searched). Returns the URLs; the client saves them.
 */
export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false }, { status: 403 });
  const p = await getProject(v, params.id);
  if (!p) return NextResponse.json({ ok: false }, { status: 404 });
  // ?check=1: sort the plans already on the project (older projects kept dead links and 3D renders).
  if (req.nextUrl.searchParams.get("check")) { const c = await checkPlans(p.listing.floorPlanImages); return NextResponse.json({ ok: true, floorPlans: c.urls, crops: c.crops, floors: c.floors }); }
  if (!p.listing.url) return NextResponse.json({ ok: false }, { status: 404 });
  const r = await importListing(p.listing.url, req.headers.get("cookie")).catch(() => null);
  return NextResponse.json({ ok: true, floorPlans: r?.ok ? r.listing.floorPlanImages : [], crops: r?.ok ? r.listing.planCrops ?? {} : {}, floors: r?.ok ? r.listing.planFloors ?? {} : {} });
}

/**
 * POST { imageUrl, area }: read the listing's floor plan with a vision model.
 * The result is a draft in metres, cleaned so walls line up. The user checks it.
 */
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false }, { status: 403 });
  const p = await getProject(v, params.id);
  if (!p) return NextResponse.json({ ok: false }, { status: 404 });
  const key = process.env.OPENAI_API_KEY;
  if (!key && !process.env.ANTHROPIC_API_KEY) return NextResponse.json({ ok: false, error: "AI-nøglen mangler på serveren." }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { imageUrl?: string; area?: number | null; aspect?: number | null };
  // Either the member's own uploaded image (read from storage and sent inline) or a public image on the web.
  const own = `/api/projekter/${p.id}/plantegning/billede`;
  let imageUrl: string | null = null;
  if (body.imageUrl?.startsWith(own)) {
    const b = await readBlob(planImagePath(p.id));
    if (b) imageUrl = `data:${b.type};base64,${Buffer.from(b.bytes).toString("base64")}`;
  } else if (body.imageUrl && /^https:\/\//.test(body.imageUrl)) imageUrl = body.imageUrl;
  if (!imageUrl) return NextResponse.json({ ok: false, error: "Vælg en plantegning, eller indsæt et billede af den." }, { status: 400 });

  // The model gives every rectangle as a share of the image (0–1). We turn that into metres ourselves, from the
  // image's shape and the official area, so the drawing always sits exactly on the image and has the right size.
  const aspect = Number(body.aspect) > 0.2 && Number(body.aspect) < 5 ? Number(body.aspect) : 0.75;
  const prompt = `Du får en dansk plantegning af én bolig${body.area ? ` på ca. ${body.area} m²` : ""}. Aflæs hvert rum som et eller flere akseparallelle rektangler.
Koordinater er ANDELE af billedet: x og w som andel af billedets bredde (0-1), y og h som andel af billedets højde (0-1). (0,0) er øverste venstre hjørne.
Regler:
- Rummene må ALDRIG overlappe. Hvert stykke gulv hører til præcis ét rum.
- Rum, der ligger op ad hinanden, skal have præcis samme koordinat på den fælles væg (mål til vægmidten).
- L-formede rum = flere rektangler i samme rum. Tag gange, entré, toilet, depot og skabsrum med som egne rum.
- Altaner og terrasser får kind "altan".
- Står der mål på tegningen (fx "3,4 x 4,2 m" eller "12 m²"), så angiv dem i "areaM2" for rummet.
Svar KUN med JSON: {"rooms": [{"name": "Stue", "kind": "<en af: ${KINDS.join(", ")}>", "areaM2": <tal eller null>, "rects": [{"x":0.1,"y":0.2,"w":0.3,"h":0.25}]}], "note": "<kort: hvad der var svært at aflæse>"}`;

  let out: { rooms?: { name?: string; kind?: string; areaM2?: number | null; rects?: { x: number; y: number; w: number; h: number }[] }[]; note?: string } = {};
  let failed: string | null = null;
  if (key) {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_VISION_MODEL || "gpt-4.1",
        response_format: { type: "json_object" },
        temperature: 0,
        messages: [{ role: "user", content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: imageUrl, detail: "high" } }] }],
      }),
      signal: AbortSignal.timeout(80_000),
    }).catch(() => null);
    if (r?.ok) {
      const j = (await r.json().catch(() => null)) as { choices?: { message?: { content?: string } }[] } | null;
      try { out = JSON.parse(j?.choices?.[0]?.message?.content ?? "{}"); } catch { /* handled below */ }
    } else failed = `AI-tjenesten svarede ikke (${r?.status ?? "ingen forbindelse"}).`;
  }
  // OpenAI missing, out of quota or down: Claude reads the same drawing with the same prompt.
  if ((!key || failed) && process.env.ANTHROPIC_API_KEY) {
    const m = imageUrl.match(/^data:([^;]+);base64,(.+)$/);
    const img = m ? { media_type: m[1], data: m[2] } : await fetchImageB64(imageUrl);
    if (img) {
      const c = await claudeJson("Du aflæser danske plantegninger præcist og svarer kun med JSON.", [{ type: "image", source: { type: "base64", ...img } }, { type: "text", text: prompt }], { maxTokens: 16000, effort: "medium", timeoutMs: 100_000 });
      if (c.data) { out = c.data; failed = null; } else failed = c.error ?? failed;
    }
  }
  if (failed) return NextResponse.json({ ok: false, error: failed }, { status: 502 });
  // Some models answer in percent or pixels: bring everything to 0–1 first.
  const raw = (out.rooms ?? []).flatMap((x) => x.rects ?? []).flatMap((q) => [q.x + q.w, q.y + q.h]).filter(Number.isFinite);
  const maxV = raw.length ? Math.max(...raw) : 1;
  const unit = maxV > 1.05 ? (maxV <= 100 ? 100 : maxV) : 1;
  const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
  const rooms = (out.rooms ?? []).map((x) => ({
    name: String(x.name ?? "Rum").slice(0, 40),
    kind: (KINDS.includes(x.kind as RoomKind) ? x.kind : "andet") as RoomKind,
    areaM2: Number(x.areaM2) > 0.5 && Number(x.areaM2) < 200 ? Number(x.areaM2) : null,
    rects: (x.rects ?? []).filter((q) => [q.x, q.y, q.w, q.h].every((n) => Number.isFinite(n)) && q.w > 0 && q.h > 0)
      .map((q) => { const x1 = clamp01(q.x / unit), y1 = clamp01(q.y / unit), x2 = clamp01((q.x + q.w) / unit), y2 = clamp01((q.y + q.h) / unit); return { x: x1, y: y1 * aspect, w: x2 - x1, h: (y2 - y1) * aspect }; })
      .filter((q) => q.w > 0.005 && q.h > 0.005),
  })).filter((x) => x.rects.length);
  if (!rooms.length) return NextResponse.json({ ok: false, error: "AI'en kunne ikke finde rum på tegningen. Tegn dem selv." }, { status: 422 });

  // Scale (metres per image width). 1) Rooms with a written m² on the drawing, median. 2) The official area minus ~8 % walls.
  const unitArea = (x: (typeof rooms)[number]) => x.rects.reduce((s, q) => s + q.w * q.h, 0);
  const inside = rooms.filter((x) => x.kind !== "altan");
  const fromLabels = rooms.filter((x) => x.areaM2 && unitArea(x) > 0).map((x) => Math.sqrt(x.areaM2! / unitArea(x))).sort((a, b) => a - b);
  const total = inside.reduce((s, x) => s + unitArea(x), 0);
  const fromArea = body.area && total > 0 ? Math.sqrt((body.area * 0.92) / total) : null;
  let widthM = fromLabels.length >= 2 ? fromLabels[Math.floor(fromLabels.length / 2)] : fromArea ?? 12;
  // Written m² that disagree with BBR by more than 12 % are more likely misread than BBR is wrong.
  if (fromArea && Math.abs(widthM / fromArea - 1) > 0.12) widthM = fromArea;
  widthM = Math.min(150, Math.max(3, widthM));

  const toM = (q: { x: number; y: number; w: number; h: number }) => ({ x: q.x * widthM, y: q.y * widthM, w: q.w * widthM, h: q.h * widthM });
  const metric = rooms.map((x) => ({ ...x, rects: x.rects.map(toM) }));
  const sx = snapLines(metric.flatMap((x) => x.rects.flatMap((q) => [q.x, q.x + q.w])), 0.15);
  const sy = snapLines(metric.flatMap((x) => x.rects.flatMap((q) => [q.y, q.y + q.h])), 0.15);
  const snapped: Plan = {
    source: "ai", openings: [], bearing: {}, note: out.note ? String(out.note).slice(0, 300) : undefined,
    rooms: metric.map((x) => ({ id: newId("r"), name: x.name, kind: x.kind, rects: x.rects.map((q) => { const x1 = sx(q.x), x2 = sx(q.x + q.w), y1 = sy(q.y), y2 = sy(q.y + q.h); return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }; }).filter((q) => q.w >= 0.4 && q.h >= 0.4) })).filter((x) => x.rects.length),
  };
  // Whatever the model did, no floor is counted twice.
  const plan = resolveOverlaps(snapped);
  if (!plan.rooms.length) return NextResponse.json({ ok: false, error: "AI'en kunne ikke finde rum på tegningen. Tegn dem selv." }, { status: 422 });
  widthM = Math.round(widthM * 100) / 100;
  return NextResponse.json({ ok: true, plan, widthM });
}
