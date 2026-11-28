import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { getProject, photoPath } from "@/lib/brrrr/store";
import { readBlob } from "@/lib/app/store";
import { checkVisual, higgsfieldAccess, nearestAspect, renderWithHiggsfield } from "@/lib/brrrr/design-ai";
import { planKey, roomBrief, type Design, type Visual } from "@/lib/brrrr/design";
import { ROOM_LABEL } from "@/lib/brrrr/floorplan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Every after picture costs a render and a check: a cap per proposal. */
const MAX_VISUALS = 8;

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36";
async function grab(url: string): Promise<{ bytes: Buffer; type: string } | null> {
  const r = await fetch(url, { headers: { "user-agent": UA, accept: "image/jpeg,image/png,image/webp,image/*;q=0.8" }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!r?.ok) return null;
  let type = (r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (type === "image/jpg") type = "image/jpeg";
  if (!["image/jpeg", "image/png", "image/webp"].includes(type)) return null;
  const bytes = Buffer.from(await r.arrayBuffer());
  return bytes.length > 1024 && bytes.length < 8_000_000 ? { bytes, type } : null;
}

/** GET: can the server make after pictures, and if not, exactly why. */
export async function GET() {
  const a = higgsfieldAccess();
  return NextResponse.json({ ok: true, higgsfield: a.ok ? a.via : null, reason: a.ok ? null : a.reason, checker: !!process.env.ANTHROPIC_API_KEY });
}

/**
 * POST { roomId, aspect, design }: one after picture of one room, from its original photo and
 * the approved design. Rendered with Higgsfield, then checked against the photo and the plan.
 * A picture that fails the check is made once more; failing twice, it is withheld.
 */
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const t0 = Date.now();
  const { id } = await props.params;
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false }, { status: 403 });
  const p = await getProject(v, id);
  if (!p?.plan.before) return NextResponse.json({ ok: false }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { roomId?: string; photoUrl?: string; aspect?: number; design?: Design };
  const design = body.design;
  if (!design?.approved || design.approved.hash !== planKey(p.plan.before)) return NextResponse.json({ ok: false, error: "Godkend et forslag for planen, som den er nu, før der laves efterbilleder." }, { status: 409 });
  const roomId = String(body.roomId ?? "");
  if (design.visuals.filter((x) => x.status === "godkendt").length >= MAX_VISUALS) return NextResponse.json({ ok: false, error: `Højst ${MAX_VISUALS} efterbilleder pr. forslag.` }, { status: 409 });
  const shots = design.reading.photos.filter((x) => x.roomId === roomId && p.listing.images.includes(x.url)).sort((a, b) => b.confidence - a.confidence);
  // A photo the member chose (any listing photo, or their own) for the room; else the architect's best photo of it.
  const want = String(body.photoUrl ?? "");
  const own = (p.photos ?? []).find((x) => x.url === want) ?? null;
  const listed = !!want && p.listing.images.includes(want) && !p.listing.floorPlanImages.includes(want);
  const shot = want && (own || listed)
    ? design.reading.photos.find((x) => x.url === want && x.roomId === roomId) ?? { url: want, roomId, camera: "samme kamera som på fotoet", shows: "rummet, som det ser ud i dag", confidence: 1 }
    : shots[0];
  const now = new Date().toISOString();
  const base: Omit<Visual, "status" | "url" | "reasons" | "attempts" | "provider" | "checkedBy"> = { id: `vis-${roomId}-${Date.now().toString(36)}`, roomId, photoUrl: shot?.url ?? "", camera: shot?.camera ?? "", prompt: "", at: now };
  if (!shot) return NextResponse.json({ ok: true, visual: { ...base, url: null, status: "blokeret", reasons: ["Der er intet foto af rummet i annoncen, så der er ingen kameravinkel at vise efter-billedet fra."], attempts: 0, provider: null, checkedBy: null } satisfies Visual });

  const brief = roomBrief(design, p.plan.before, roomId);
  if (!brief.room) return NextResponse.json({ ok: true, visual: { ...base, url: null, status: "blokeret", reasons: ["Rummet findes ikke i det godkendte forslag."], attempts: 0, provider: null, checkedBy: null } satisfies Visual });
  const kind = ROOM_LABEL[brief.room.kind].toLowerCase();
  const era = p.bbr?.yearBuilt ?? p.listing.yearBuilt;
  const finishes = brief.finishes.map((f) => `${f.area}: ${f.text}`).join("; ");
  const spec = [
    `Rum: ${brief.room.name} (${kind}). Kamera: ${shot.camera}. Fotoet viser: ${shot.shows}.`,
    `Bevares præcist: ${brief.keep.join(" ")}`,
    brief.changes.length ? `Planens ændringer i rummet: ${brief.changes.join(" ")}` : "Planens ændringer i rummet: ingen vægge eller døre ændres.",
    `Overflader og indretning: ${finishes || "nye overflader i samme udtryk som resten af boligen"}.`,
    `Samlet udtryk: ${design.concept.expression} Farver: ${design.concept.palette}. Materialer: ${design.concept.materials}. Lys: ${design.concept.light}.`,
  ].join("\n");
  const prompt = `Edit this real photo of a ${kind} in a Danish ${p.listing.type === "lejlighed" ? "apartment" : "house"}${era ? ` built around ${era}` : ""} to show the same room after renovation. Keep EXACTLY the same camera position, lens and angle, the same room shape and ceiling height, every window (count, position, size, frames), every door position, radiators, beams, chimney and other fixed elements. ${brief.changes.length ? `Apply only these layout changes: ${brief.changes.join(" ")} ` : "Do not move, add or remove any wall, window or door. "}New finishes and furnishing: ${finishes || "fresh, coherent Scandinavian finishes"}. Overall: ${design.concept.expression} Palette: ${design.concept.palette}. Materials: ${design.concept.materials}. Light: ${design.concept.light}. Photorealistic real-estate photo, natural daylight, no people, no text, no watermark.`.slice(0, 3800);

  const access = higgsfieldAccess();
  if (!access.ok) return NextResponse.json({ ok: true, visual: { ...base, url: null, status: "blokeret", reasons: [access.reason], attempts: 0, provider: null, checkedBy: null } satisfies Visual });
  const ownBlob = own ? await readBlob(photoPath(p.id, own.id)) : null;
  const photo = own ? (ownBlob ? { bytes: Buffer.from(ownBlob.bytes), type: ownBlob.type } : null) : await grab(shot.url);
  if (!photo) return NextResponse.json({ ok: true, visual: { ...base, url: null, status: "fejl", reasons: [own ? "Dit foto kunne ikke hentes." : "Det originale foto kunne ikke hentes fra annoncen."], attempts: 0, provider: null, checkedBy: null } satisfies Visual });
  const aspect = nearestAspect(Number(body.aspect) > 0.2 && Number(body.aspect) < 5 ? Number(body.aspect) : 4 / 3);
  const beforeImg = { media_type: photo.type, data: photo.bytes.toString("base64") };

  let attempts = 0, reasons: string[] = [], provider: string | null = null, checkedBy: string | null = null;
  let extra = "";
  while (attempts < 2 && Date.now() - t0 < 150_000) {
    attempts++;
    const r = await renderWithHiggsfield(photo, `${prompt}${extra}`, aspect, 120_000);
    provider = r.provider;
    if (!r.url) return NextResponse.json({ ok: true, visual: { ...base, url: null, status: "fejl", reasons: [r.error ?? "Higgsfield gav intet billede."], attempts, provider, checkedBy } satisfies Visual });
    const after = await grab(r.url);
    if (!after) { reasons = ["Efterbilledet kunne ikke hentes til kontrol."]; continue; }
    const c = await checkVisual(beforeImg, { media_type: after.type, data: after.bytes.toString("base64") }, spec);
    checkedBy = c.model;
    // Never shown unchecked: without the checker the picture is withheld and the page says why.
    if (c.pass === null) return NextResponse.json({ ok: true, visual: { ...base, url: null, status: "ikke kontrolleret", reasons: [`Billedet blev lavet, men kunne ikke kontrolleres mod plan og foto (${(c.error ?? "ukendt fejl").replace(/\.$/, "")}). Derfor vises det ikke.`], attempts, provider, checkedBy } satisfies Visual });
    if (c.pass) return NextResponse.json({ ok: true, visual: { ...base, url: r.url, status: "godkendt", reasons: c.reasons, attempts, provider, checkedBy } satisfies Visual });
    reasons = c.reasons.length ? c.reasons : ["Billedet passede ikke med planen."];
    extra = ` Previous attempt was rejected because: ${reasons.join("; ")}. Fix exactly this.`;
  }
  return NextResponse.json({ ok: true, visual: { ...base, url: null, status: "afvist", reasons, attempts, provider, checkedBy } satisfies Visual });
}
