import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { getProject, readPrices } from "@/lib/brrrr/store";
import { priceList } from "@/lib/brrrr/renovation";
import { buildProposal } from "@/lib/brrrr/proposal";
import { minDim, outerWall } from "@/lib/brrrr/architect";
import { innerWalls, roomArea, ROOM_LABEL, type Plan } from "@/lib/brrrr/floorplan";
import { aiJson } from "@/lib/ai-json";
import type { Advice } from "@/lib/brrrr/project";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const tk = (n: number) => `${Math.round(n / 1000).toLocaleString("da-DK")}.000 kr`;
const num = (n: number) => n.toLocaleString("da-DK", { maximumFractionDigits: 1 });

const SYSTEM = `Du er en erfaren dansk arkitekt, der hjælper en privat investor med at se, hvad der kan give en bolig mere værdi.
Investoren har tegnet boligens plantegning og skal selv tegne ændringerne bagefter. Du skal fortælle konkret, hvad de skal tegne, og hvor.
Du får en liste med ændringer, som allerede er regnet igennem med pris og værdi. Ydervæggene må ikke flyttes.
Skriv sådan:
- Almindeligt, professionelt dansk. Som en arkitekt, der taler med en kunde. Korte sætninger.
- Konkret: brug rummenes navne og mål. Sig fx "Sæt en væg midt i stuen på 28 m², så I får et værelse på ca. 12 m² ud mod gården."
- Ingen fyldord og ingen AI-sprog. Undgå ord som "potentiale", "optimere", "spænd", "løfte", "attraktiv", "værdiskabende", "oplagt".
- Ingen beløb, procenter eller arealer, der ikke står i input. Ingen "du", skriv "I".
Svar med JSON: {"take": "1-2 sætninger: det vigtigste for netop denne bolig", "items": [{"id": "<id fra listen>", "how": "1-2 sætninger: hvad I tegner, og hvor"}], "extra": ["højst 2 korte iagttagelser uden beløb, kun hvis de er nyttige"]}`;

/** POST { before }: what would add real value to this home, in words, with the computed cost and value of each idea. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false }, { status: 403 });
  const stored = await getProject(v, params.id);
  if (!stored) return NextResponse.json({ ok: false }, { status: 404 });
  // The page sends its current drawing (the last edit may not be saved yet).
  const body = (await req.json().catch(() => ({}))) as { before?: Plan };
  const before = body.before && Array.isArray(body.before.rooms) && body.before.rooms.length <= 60 ? body.before : stored.plan.before;
  if (!before?.rooms.length) return NextResponse.json({ ok: false, error: "Tegn plantegningen først (trin 2)." }, { status: 400 });
  const p = { ...stored, plan: { ...stored.plan, before } };
  const prices = priceList((await readPrices()).overrides);
  const pr = buildProposal(p, prices, [], 5);
  if (!pr) return NextResponse.json({ ok: false, error: "Boligen mangler en markedsværdi (trin 1), så værdien af ændringer kan ikke regnes." }, { status: 400 });

  const items: Advice["items"] = pr.steps.map((s) => ({ id: s.id, title: s.title, how: s.why, cost: s.cost, value: s.value, net: s.net, note: s.flags[0] ?? null }));
  let take = items.length
    ? `De ${items.length === 1 ? "ændring" : `${items.length} ændringer`} herunder betaler sig i jeres plan. De øverste giver mest.`
    : "Ingen ombygning inden for boligens ydervægge giver mere værdi, end den koster. Brug pengene på stand og vedligehold.";
  let extra: string[] = [];
  let source: string | null = null;

  const outer = outerWall(before);
  const walls = innerWalls(before);
  const name = (id: string) => before.rooms.find((r) => r.id === id)?.name ?? "?";
  const plan = before.rooms.map((r) => {
    const nb = walls.filter((w) => w.rooms.includes(r.id)).map((w) => `${name(w.rooms.find((x) => x !== r.id)!)} (${num(w.length)} m fælles væg)`);
    return `- ${r.name} (${ROOM_LABEL[r.kind]}): ${num(roomArea(r))} m², ${num(minDim(r))} m bred, ${num(outer.get(r.id) ?? 0)} m ydervæg (vinduer). Ligger op ad: ${nb.join(", ") || "intet"}`;
  }).join("\n");
  const user = [
    `BOLIG: ${p.listing.type}, ${p.listing.area ?? p.bbr?.area ?? "?"} m², bygget ${p.bbr?.yearBuilt ?? p.listing.yearBuilt ?? "ukendt år"}, stand: ${p.condition}.`,
    `PLANTEGNING:\n${plan}`,
    items.length ? `ÆNDRINGER, DER BETALER SIG (bedst først):\n${pr.steps.map((s) => `- id ${s.id}: ${s.title}. Koster ca. ${tk(s.cost)}, boligen bliver ca. ${tk(s.value)} mere værd. ${s.flags.join(" ")}`).join("\n")}` : "ÆNDRINGER: ingen betaler sig.",
  ].join("\n\n");
  const ai = await aiJson<{ take?: string; items?: { id?: string; how?: string }[]; extra?: string[] }>(SYSTEM, user, { maxTokens: 1000 });
  if (ai.data) {
    const clip = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
    const how = new Map((ai.data.items ?? []).filter((x) => x?.id && x.how).map((x) => [x.id!, clip(x.how, 320)]));
    // The written advice already covers the caveat, so it is not repeated underneath.
    for (const it of items) if (how.get(it.id)) { it.how = how.get(it.id)!; it.note = null; }
    if (ai.data.take) take = clip(ai.data.take, 300);
    extra = (ai.data.extra ?? []).map((x) => clip(x, 220)).filter(Boolean).slice(0, 2);
    source = ai.source;
  }
  const advice: Advice = { at: new Date().toISOString(), take, items, extra, source };
  return NextResponse.json({ ok: true, advice });
}
