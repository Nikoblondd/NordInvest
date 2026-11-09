import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { getProject } from "@/lib/brrrr/store";
import { newId, snapLines, ROOM_LABEL, type Plan, type RoomKind } from "@/lib/brrrr/floorplan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const KINDS = Object.keys(ROOM_LABEL) as RoomKind[];

/**
 * POST { imageUrl, area }: read the listing's floor plan with a vision model.
 * The result is a draft in metres, cleaned so walls line up. The user checks it.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false }, { status: 403 });
  const p = await getProject(v, params.id);
  if (!p) return NextResponse.json({ ok: false }, { status: 404 });
  const key = process.env.OPENAI_API_KEY;
  if (!key) return NextResponse.json({ ok: false, error: "AI-nøglen (OPENAI_API_KEY) mangler på serveren." }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { imageUrl?: string; area?: number | null };
  const imageUrl = body.imageUrl && p.listing.floorPlanImages.concat(p.plan.imageUrl ?? []).includes(body.imageUrl) ? body.imageUrl : null;
  if (!imageUrl) return NextResponse.json({ ok: false, error: "Vælg en af annoncens plantegninger." }, { status: 400 });

  const prompt = `Du får en dansk plantegning af én bolig${body.area ? ` på ca. ${body.area} m²` : ""}. Aflæs hvert rum som en eller flere akseparallelle rektangler i meter.
Koordinatsystem: (0,0) er billedets øverste venstre hjørne; x mod højre, y nedad, begge i meter. Brug målene på tegningen, hvis de står der; ellers skøn målestokken ud fra døre (ca. 0,8-0,9 m) og det samlede areal.
Rum, der ligger op ad hinanden, skal have præcis samme koordinat på den fælles væg. L-formede rum = flere rektangler.
Svar KUN med JSON: {"imageWidthM": <billedets fulde bredde i meter>, "rooms": [{"name": "Stue", "kind": "<en af: ${KINDS.join(", ")}>", "rects": [{"x":0,"y":0,"w":0,"h":0}]}], "note": "<kort: hvad der var svært at aflæse>"}`;

  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.OPENAI_VISION_MODEL || "gpt-4.1",
      response_format: { type: "json_object" },
      temperature: 0,
      messages: [{ role: "user", content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: imageUrl, detail: "high" } }] }],
    }),
    signal: AbortSignal.timeout(100_000),
  }).catch(() => null);
  if (!r?.ok) return NextResponse.json({ ok: false, error: `AI-tjenesten svarede ikke (${r?.status ?? "ingen forbindelse"}).` }, { status: 502 });
  const j = (await r.json().catch(() => null)) as { choices?: { message?: { content?: string } }[] } | null;
  let out: { imageWidthM?: number; rooms?: { name?: string; kind?: string; rects?: { x: number; y: number; w: number; h: number }[] }[]; note?: string } = {};
  try { out = JSON.parse(j?.choices?.[0]?.message?.content ?? "{}"); } catch { /* handled below */ }
  const rooms = (out.rooms ?? []).map((x) => ({
    name: String(x.name ?? "Rum").slice(0, 40),
    kind: (KINDS.includes(x.kind as RoomKind) ? x.kind : "andet") as RoomKind,
    rects: (x.rects ?? []).filter((q) => [q.x, q.y, q.w, q.h].every((n) => Number.isFinite(n)) && q.w >= 0.5 && q.h >= 0.5 && q.w < 60 && q.h < 60),
  })).filter((x) => x.rects.length);
  if (!rooms.length) return NextResponse.json({ ok: false, error: "AI'en kunne ikke finde rum på tegningen. Tegn dem selv." }, { status: 422 });

  const sx = snapLines(rooms.flatMap((x) => x.rects.flatMap((q) => [q.x, q.x + q.w])));
  const sy = snapLines(rooms.flatMap((x) => x.rects.flatMap((q) => [q.y, q.y + q.h])));
  const plan: Plan = {
    source: "ai", openings: [], bearing: {}, note: out.note ? String(out.note).slice(0, 300) : undefined,
    rooms: rooms.map((x) => ({ id: newId("r"), name: x.name, kind: x.kind, rects: x.rects.map((q) => { const x1 = sx(q.x), x2 = sx(q.x + q.w), y1 = sy(q.y), y2 = sy(q.y + q.h); return { x: x1, y: y1, w: Math.max(0.6, x2 - x1), h: Math.max(0.6, y2 - y1) }; }) })),
  };
  const widthM = Number(out.imageWidthM) > 2 && Number(out.imageWidthM) < 200 ? Number(out.imageWidthM) : null;
  return NextResponse.json({ ok: true, plan, widthM });
}
