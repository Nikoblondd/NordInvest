import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { getProject } from "@/lib/brrrr/store";
import { aiJson } from "@/lib/ai-json";
import type { ProjectProfile, Unit } from "@/lib/brrrr/project";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SYSTEM = `Du hjælper en dansk ejendomsinvestor med at sætte et projekt op i et beregningsværktøj.
Investoren beskriver ejendommen og sin plan med egne ord. Du oversætter det til tal, som beregningen kan bruge.
Du får også mæglerens tal og registeroplysninger. Investorens egne ord vinder over mæglerens.
Svar med JSON:
{"units": [{"name": "kort navn", "kind": "bolig" | "erhverv", "area": m² eller null, "rentNow": nuværende leje kr./md. eller null, "rentAfter": leje efter planen kr./md. eller null}],
 "extraWork": [{"text": "kort beskrivelse af arbejdet", "cost": kr. i alt}],
 "extraCosts": [{"text": "kort beskrivelse", "amount": kr. pr. måned}],
 "notes": ["højst 4 korte sætninger om, hvad du har lagt ind, og hvad investoren bør tjekke"]}
Regler:
- Lejemål: ét pr. lejlighed, butik, værksted osv. Brug mæglerens lejemål som udgangspunkt, og ret dem efter investorens beskrivelse. Fordel en samlet leje på lejemålene efter areal, hvis kun summen kendes, og skriv det i notes.
- extraWork: kun arbejde, der IKKE er almindelig overfladerenovering af et rum (køkken, bad, gulve, maling, el, vinduer regnes andetsteds). Fx opdeling til flere lejemål, ny trappe, tag, facade, nye installationer i et erhvervslokale. Har investoren ikke sat en pris, så giv et forsigtigt dansk overslag og skriv "(skøn)" sidst i teksten.
- rentAfter kun, hvis investoren nævner leje efter renovering, eller planen tydeligt skaber et nyt lejemål. Husk at lejen i ældre udlejningsejendomme ofte er reguleret. Nævn det i notes, hvis det er relevant.
- Ingen beløb uden grundlag i input, ud over "(skøn)"-overslag på arbejde.
- Almindeligt, professionelt dansk. Ingen fyldord.`;

const num = (x: unknown, max: number) => { const n = Number(x); return Number.isFinite(n) && n > 0 && n < max ? Math.round(n) : null; };
const clip = (x: unknown, n: number) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** POST { text }: read the member's own description into leases, extra work and extra costs. One call. */
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false }, { status: 403 });
  const p = await getProject(v, params.id);
  if (!p) return NextResponse.json({ ok: false }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { text?: string };
  const text = clip(body.text, 3000);
  if (text.length < 10) return NextResponse.json({ ok: false, error: "Skriv lidt mere om ejendommen og jeres plan." }, { status: 400 });
  const F = p.listing.facts;
  const units = p.profile?.units ?? F?.units ?? [];
  const user = [
    `EJENDOM: ${p.listing.address}. Type: ${p.listing.rawType ?? p.listing.type}. Udbudspris: ${p.listing.price ?? "ukendt"} kr. Byggeår: ${p.bbr?.yearBuilt ?? p.listing.yearBuilt ?? "ukendt"}.`,
    `BBR: ${p.bbr?.unitsInProperty ?? "?"} boliger i ejendommen.`,
    F ? `MÆGLERENS TAL: lejeindtægt ${F.annualRent ?? "?"} kr./år, driftsudgifter ${F.operatingYear ?? "?"} kr./år, afkast ${F.yieldPct ?? "?"} %, boligareal ${F.housingArea ?? "?"} m², erhvervsareal ${F.commercialArea ?? "?"} m². ${F.highlights.join(" ")}` : "MÆGLERENS TAL: ingen.",
    units.length ? `LEJEMÅL NU:\n${units.map((u) => `- ${u.name} (${u.kind}): ${u.area ?? "?"} m², leje ${u.rentNow ?? "?"} kr./md.`).join("\n")}` : "LEJEMÅL NU: ingen kendte.",
    `INVESTORENS BESKRIVELSE:\n${text}`,
  ].join("\n\n");
  const ai = await aiJson<{ units?: Partial<Unit & { rentNow: number; rentAfter: number }>[]; extraWork?: { text?: string; cost?: number }[]; extraCosts?: { text?: string; amount?: number }[]; notes?: string[] }>(SYSTEM, user, { maxTokens: 1200 });
  if (!ai.data) { console.error("profil: no answer", ai.errors); return NextResponse.json({ ok: false, error: "Der kom ikke noget svar. Prøv igen om lidt." }, { status: 502 }); }
  const d = ai.data;
  const profile: ProjectProfile = {
    text,
    units: (d.units ?? []).filter((u) => u?.name).slice(0, 60).map((u, i) => ({
      id: `u${i + 1}`, name: clip(u.name, 60), kind: u.kind === "erhverv" ? "erhverv" : "bolig",
      area: num(u.area, 100_000), rentNow: num(u.rentNow, 10_000_000), rentAfter: num(u.rentAfter, 10_000_000),
    })),
    extraWork: (d.extraWork ?? []).filter((w) => w?.text).slice(0, 20).map((w, i) => ({ id: `w${i + 1}`, text: clip(w.text, 120), cost: num(w.cost, 1e9) ?? 0 })),
    extraCosts: (d.extraCosts ?? []).filter((c) => c?.text).slice(0, 10).map((c, i) => ({ id: `c${i + 1}`, text: clip(c.text, 100), amount: num(c.amount, 1e7) ?? 0 })),
    notes: (d.notes ?? []).map((x) => clip(x, 240)).filter(Boolean).slice(0, 4),
    at: new Date().toISOString(),
    source: ai.source,
  };
  return NextResponse.json({ ok: true, profile });
}
