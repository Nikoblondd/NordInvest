import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { getProject, readPrices } from "@/lib/brrrr/store";
import { derive } from "@/lib/brrrr/model";
import { priceList, suggest } from "@/lib/brrrr/renovation";
import { checkPlan, counts, describePlan, ideas, planHash } from "@/lib/brrrr/architect";
import { structured } from "@/lib/app/agent-ai";
import type { ArchReview, Project } from "@/lib/brrrr/project";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const kr = (n: number) => `${Math.round(n / 1000).toLocaleString("da-DK")} t.kr.`;

const SYSTEM = `Du er en erfaren dansk arkitekt og ombygningsrådgiver for private ejendomsinvestorer.
Du vurderer en renoveringsplan for én bolig: om ændringerne er realistiske at bygge, og hvilke af de beregnede idéer der giver mening.
Regler:
- Du må kun anbefale idéer og rettelser ved deres id fra input. Du opfinder ingen nye beløb, arealer eller procenter: brug kun tal, der står i input.
- Tjek realisme: dagslys og redningsåbning i rum til ophold (BR18), vådrum tæt på afløb og faldstamme, bærende vægge (ingeniør og byggetilladelse), ejerforeningens godkendelse i ejerlejligheder, adgang til rum (et værelse må ikke kun kunne nås gennem et andet værelse), om køkken og bad stadig findes.
- Vær kritisk og konkret. Sig det tydeligt, hvis noget ikke kan lade sig gøre, eller koster mere end det løfter.
- Skriv kort, professionelt dansk. Ingen spørgsmål, ingen "du", ingen udråbstegn.`;

const TOOL = {
  name: "vurdering",
  description: "Arkitektens vurdering af planen.",
  input_schema: {
    type: "object",
    properties: {
      realistic: { type: "string", enum: ["ja", "delvist", "nej"], description: "Kan planen bygges som tegnet?" },
      summary: { type: "string", description: "2-3 sætninger: samlet vurdering." },
      points: { type: "array", maxItems: 5, items: { type: "object", properties: { level: { type: "string", enum: ["ok", "advarsel", "fejl"] }, text: { type: "string" } }, required: ["level", "text"] } },
      recommend: { type: "array", maxItems: 3, description: "Id'er fra IDÉER eller RETTELSER, bedste først.", items: { type: "object", properties: { id: { type: "string" }, why: { type: "string", description: "Én sætning." } }, required: ["id", "why"] } },
      avoid: { type: "array", maxItems: 3, items: { type: "string" }, description: "Ting der ikke giver mening i planen, én sætning hver." },
    },
    required: ["realistic", "summary", "points", "recommend", "avoid"],
  },
};

/** POST: one Claude review of the plan after. Claude only picks and explains among the code-computed ideas and fixes. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false }, { status: 403 });
  const stored = await getProject(v, params.id);
  if (!stored) return NextResponse.json({ ok: false }, { status: 404 });
  // The page sends its current plan and choices (it may not have saved the last edit yet). Only these fields are taken.
  const raw = await req.text();
  const body = (raw.length < 300_000 ? JSON.parse(raw || "{}") : {}) as Partial<Pick<Project, "plan" | "selection" | "condition" | "assumptions" | "market">>;
  const p: Project = {
    ...stored,
    plan: body.plan && Array.isArray(body.plan.before?.rooms ?? []) ? { ...stored.plan, before: body.plan.before ?? stored.plan.before, after: body.plan.after ?? null } : stored.plan,
    selection: body.selection && typeof body.selection === "object" && body.selection.rooms ? body.selection : stored.selection,
    condition: body.condition && ["renoveringskraevende", "slidt", "middel", "god"].includes(body.condition) ? body.condition : stored.condition,
    assumptions: body.assumptions ? { ...stored.assumptions, renovatedPpm: Number(body.assumptions.renovatedPpm) > 0 ? Number(body.assumptions.renovatedPpm) : null } : stored.assumptions,
    market: body.market ?? stored.market,
  };
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ ok: false, error: "AI er ikke slået til på serveren." }, { status: 503 });
  const prices = priceList((await readPrices()).overrides);
  const d = derive(p, prices);
  if (!d.before.rooms.length) return NextResponse.json({ ok: false, error: "Tegn plantegningen først." }, { status: 400 });
  const hash = planHash(d.after, d.selection, p.condition);
  if (p.architect?.hash === hash) return NextResponse.json({ ok: true, hash, review: p.architect.review, cached: true });

  const isFlat = p.listing.type === "lejlighed";
  const issues = checkPlan(d.before, d.after, { isFlat, movedBath: p.selection.movedBath, movedKitchen: p.selection.movedKitchen, work: d.selection.rooms });
  const asIs = d.value ? d.value.asIs.mid * ((d.areaAfter ?? 1) / (d.area ?? 1)) : null;
  const cand = [...ideas(d.before, d.after, { prices, value: asIs, isFlat }), ...(d.ppmAt ? suggest({ plan: d.after, prices, ppmAt: d.ppmAt, condition: p.condition, yearBuilt: p.bbr?.yearBuilt ?? p.listing.yearBuilt, floors: p.bbr?.floors, isFlat, energyLabel: p.listing.energyLabel, rooms: p.listing.rooms, anchorPpm: d.anchor.ppm }) : [])];
  const cb = counts(d.before), ca = counts(d.after);
  const user = [
    `BOLIG: ${p.listing.type}, ${d.area ?? "?"} m² (efter: ${d.areaAfter ?? "?"} m²), opført ${p.bbr?.yearBuilt ?? p.listing.yearBuilt ?? "ukendt"}, ${p.bbr?.floors ?? "?"} etager, stand: ${p.condition}.`,
    `Værelser ${cb.bedrooms} → ${ca.bedrooms}, bad ${cb.baths} → ${ca.baths}.`,
    describePlan(d.before, d.after),
    `ÆNDRINGER: ${d.planChanged ? "vægge flyttet/fjernet" : "ingen vægændringer"}. Bærende vægge fjernet: ${p.selection.bearingRemoved.length}. Køkken flyttet: ${p.selection.movedKitchen ? "ja" : "nej"}. Bad flyttet: ${p.selection.movedBath ? "ja" : "nej"}.`,
    `BUDGET: ${kr(d.renovation)}. VÆRDI: ${d.value ? `som den står ${kr(d.value.asIs.mid)}, efter planen ${kr(d.value.after.mid)}` : "ukendt"}.`,
    `RETTELSER (fundet af tjekket):\n${issues.filter((i) => i.fix).map((i) => `- id ${i.id} [${i.level}]: ${i.text} Rettelse: ${i.fix!.label}`).join("\n") || "- ingen"}`,
    `ANDRE FUND:\n${issues.filter((i) => !i.fix).map((i) => `- [${i.level}] ${i.text}`).join("\n") || "- ingen"}`,
    `IDÉER (beregnet):\n${cand.map((s) => `- id ${s.id}: ${s.title}. Koster ${kr(s.cost.mid)}, løfter værdien ${kr(s.value.mid)} (${s.verdict}). ${s.flags.join(" ")}`).join("\n") || "- ingen"}`,
  ].join("\n\n");

  const out = (await structured(SYSTEM, user, TOOL, 900)) as Partial<ArchReview> | null;
  if (!out?.summary) return NextResponse.json({ ok: false, error: "Arkitekten svarede ikke. Prøv igen om lidt." }, { status: 502 });
  // Only ids that exist; nothing the model made up reaches the page as an action.
  const known = new Set([...issues.filter((i) => i.fix).map((i) => i.id), ...cand.map((s) => s.id)]);
  const clip = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  const review: ArchReview = {
    realistic: out.realistic === "ja" || out.realistic === "nej" ? out.realistic : "delvist",
    summary: clip(out.summary, 600),
    points: (out.points ?? []).slice(0, 5).map((x) => ({ level: (x?.level === "ok" || x?.level === "fejl" ? x.level : "advarsel") as ArchReview["points"][number]["level"], text: clip(x?.text, 300) })).filter((x) => x.text),
    recommend: (out.recommend ?? []).filter((x) => x && known.has(x.id)).slice(0, 3).map((x) => ({ id: x.id, why: clip(x.why, 240) })),
    avoid: (out.avoid ?? []).slice(0, 3).map((x) => clip(x, 240)).filter(Boolean),
  };
  return NextResponse.json({ ok: true, hash, review });
}
