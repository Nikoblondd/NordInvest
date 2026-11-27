import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { getProject, planImagePath } from "@/lib/brrrr/store";
import { readBlob } from "@/lib/app/store";
import { fetchImageB64 } from "@/lib/vision-images";
import { planImageUrl } from "@/lib/brrrr/plan-image";
import { chosenFor, drawingFloors, drawingFor } from "@/lib/brrrr/plan-floors";
import { floorsIn } from "@/lib/brrrr/floorplan";
import { ARCHITECT_SYSTEM, claudeJson, parseArchitect } from "@/lib/brrrr/design-ai";
import { describeForAgent, evaluate, lean, placeReadOpenings, planKey, type Design, type Evaluated, type SourceReading } from "@/lib/brrrr/design";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const PHOTOS = 8;

/**
 * POST: the architect agent. Reads today's plan, the listing's floor plan and interior photos,
 * proposes directions as operations, and returns them applied and validated in code.
 * The client stores the result on the project (design). Nothing here draws a plan.
 */
export async function POST(_req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const t0 = Date.now();
  const { id } = await props.params;
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false }, { status: 403 });
  const p = await getProject(v, id);
  if (!p) return NextResponse.json({ ok: false }, { status: 404 });
  const before = p.plan.before;
  if (!before?.rooms.length) return NextResponse.json({ ok: false, error: "Planen er ikke tegnet endnu. Læs eller tegn rummene i trinnet Plantegning først." }, { status: 422 });
  const estimated = /anslået/i.test(before.note ?? "");
  // A double click or a second tab never pays for the same run twice.
  if (p.design && p.design.hash === planKey(before) && Date.now() - Date.parse(p.design.at) < 120_000) return NextResponse.json({ ok: true, design: p.design });

  // The floor plan: the member's own upload from storage, else the listing's image.
  const own = `/api/projekter/${p.id}/plantegning/billede`;
  // The drawing of the plan's lowest floor, and only a drawing of that floor.
  const imgs = p.listing.floorPlanImages.map(planImageUrl).filter((u): u is string => !!u);
  const planFloor = floorsIn(before)[0] ?? 0;
  const planUrl = drawingFor(planFloor, planImageUrl(chosenFor(p.plan, planFloor)), imgs, drawingFloors(imgs, p.listing.planFloors, p.listing.type));
  let planImg: { media_type: string; data: string } | null = null;
  if (planUrl?.startsWith(own)) {
    const b = await readBlob(planImagePath(p.id));
    if (b) planImg = { media_type: b.type, data: Buffer.from(b.bytes).toString("base64") };
  } else if (planUrl) planImg = await fetchImageB64(planUrl);
  const plans = new Set(p.listing.floorPlanImages);
  const photoUrls = p.listing.images.filter((u) => !plans.has(u)).slice(0, PHOTOS);
  const photos = (await Promise.all(photoUrls.map(async (url) => ({ url, img: await fetchImageB64(url) })))).filter((x): x is { url: string; img: { media_type: string; data: string } } => !!x.img);

  const facts = {
    adresse: p.listing.address, type: p.listing.type, byggeår: p.bbr?.yearBuilt ?? p.listing.yearBuilt, areal_bbr: p.bbr?.area ?? p.listing.area,
    værelser_annonce: p.listing.rooms, pris: p.listing.price, energimærke: p.listing.energyLabel,
    vurdering: p.valuation?.status === "ok" ? { lav: p.valuation.value.low, midt: p.valuation.value.mid, høj: p.valuation.value.high, kr_pr_m2: p.valuation.ppm.mid, kilde: "NordInvests vurdering ud fra handler i området" } : null,
    marked: p.market ? { postnr: p.market.zip, renoveret_kr_m2: p.market.renovated.median, middel_kr_m2: p.market.standard.median, trænger_kr_m2: p.market.needsWork.median, kilde: "aktive annoncer på Boligsiden" } : null,
  };
  const content: unknown[] = [];
  if (planImg) content.push({ type: "text", text: `Annoncens plantegning (billedets bredde = ${(planFloor === 0 ? p.plan.imageWidthM : p.plan.floorImages?.[String(planFloor)]?.widthM) ?? "ukendt"} m):` }, { type: "image", source: { type: "base64", ...planImg } });
  photos.forEach((ph, i) => content.push({ type: "text", text: `Foto ${i + 1}:` }, { type: "image", source: { type: "base64", ...ph.img } }));
  content.push({ type: "text", text: `DATA OM BOLIGEN (kun disse tal må bruges i figures):\n${JSON.stringify(facts)}\n\nDAGENS PLAN (${before.source === "ai" ? "aflæst af plantegningen og rettet af brugeren" : estimated ? "ANSLÅET ud fra areal og antal værelser, ikke aflæst" : "tegnet af brugeren"}):\n${describeForAgent(before)}\n\n${planImg ? "" : "Der er INGEN plantegning at aflæse døre og vinduer fra.\n"}${photos.length ? "" : "Der er INGEN indvendige fotos.\n"}Løs opgave 1 og 2.` });

  const ai = await claudeJson(ARCHITECT_SYSTEM, content, { maxTokens: 24000, effort: "medium", timeoutMs: Math.max(60_000, 285_000 - (Date.now() - t0)), retries: 0 });
  if (!ai.data) return NextResponse.json({ ok: false, error: ai.error ?? "Arkitekten svarede ikke." }, { status: 502 });

  const ids = new Set(before.rooms.map((r) => r.id));
  const parsed = parseArchitect(ai.data, ids);
  // The agent works with room ids; the member reads room names.
  const names = new Map(before.rooms.map((r) => [r.id, r.name.toLowerCase()]));
  const named = (t: string) => t.replace(/\b[a-z]{1,3}[a-z0-9]{6,}\b/g, (w) => names.get(w) ?? w);
  parsed.missing = parsed.missing.map(named);
  for (const d of parsed.directions) for (const k of ["idea", "quality", "buyerAppeal", "costWarning", "critique"] as const) if (typeof d[k] === "string") (d as Record<string, unknown>)[k] = named(d[k] as string);
  const placed = planImg ? placeReadOpenings(before, parsed.readingRaw) : { openings: [], dropped: [] };
  const doors = placed.openings.filter((o) => o.kind !== "vindue").length, wins = placed.openings.filter((o) => o.kind === "vindue").length;
  const reading: SourceReading = {
    openings: placed.openings, dropped: placed.dropped,
    // Read as known only when the agent says so AND the doors and windows actually landed on walls.
    doorsKnown: !!planImg && parsed.doorsKnown && doors > 0, windowsKnown: !!planImg && parsed.windowsKnown && wins > 0,
    fixtures: parsed.fixtures, labels: parsed.labels,
    photos: parsed.photos.filter((x) => photos[x.index - 1]).map((x) => ({ url: photos[x.index - 1].url, roomId: x.roomId, camera: x.camera, shows: x.shows, confidence: x.confidence })),
    missing: [...(planImg ? [] : ["Der er ingen plantegning, så døre og vinduer kan ikke aflæses."]), ...(photos.length ? [] : ["Annoncen har ingen indvendige fotos."]), ...parsed.missing],
  };
  const ctx = { bbrArea: p.bbr?.area ?? p.listing.area ?? null, reading, isFlat: p.listing.type === "lejlighed", estimated };
  const bads = parsed.directions.map((d) => d.bad);
  const evaluated: Evaluated[] = evaluate(before, parsed.directions, ctx).map((d, i) => {
    const { bad: _b, ...x } = d as Evaluated & { bad?: string[] };
    void _b;
    return bads[i].length ? { ...x, plan: null, report: { ...x.report, ok: false, blocking: [...bads[i], ...x.report.blocking] } } : x;
  });

  const geometric = (d: Evaluated) => d.ops.some((o) => o.op !== "use");
  const pick = evaluated.find((d) => d.id === parsed.recommended && d.report.ok) ?? evaluated.find((d) => d.report.ok && geometric(d)) ?? evaluated.find((d) => d.report.ok) ?? null;
  const geoTried = evaluated.filter(geometric);
  // A changed plan is shown when at least one direction that moves walls or doors passed every check.
  const geoOk = geoTried.some((d) => d.report.ok);
  const withheld = geoOk ? [] : Array.from(new Set([...geoTried.flatMap((d) => d.report.blocking), ...reading.missing])).slice(0, 10);
  const design: Design = {
    at: new Date().toISOString(), hash: planKey(before), model: ai.model ?? "ukendt", reading, concept: parsed.concept,
    directions: evaluated.map((d, i) => lean(d, bads[i])), ctx: { bbrArea: ctx.bbrArea, isFlat: ctx.isFlat, estimated }, recommendedId: pick?.id ?? null,
    status: geoOk ? "klar" : geoTried.length || estimated || !reading.doorsKnown ? "tilbageholdt" : "klar",
    withheld, approved: null, visuals: [],
  };
  return NextResponse.json({ ok: true, design });
}
