import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { getProject, readPrices } from "@/lib/brrrr/store";
import { priceList } from "@/lib/brrrr/renovation";
import { buildProposal, proposalHash } from "@/lib/brrrr/proposal";
import { minDim, outerWall } from "@/lib/brrrr/architect";
import { innerWalls, roomArea, ROOM_LABEL } from "@/lib/brrrr/floorplan";
import { structured } from "@/lib/app/agent-ai";
import type { ProposalReview } from "@/lib/brrrr/project";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const tk = (n: number) => `${Math.round(n / 1000).toLocaleString("da-DK")} t.kr.`;
const num = (n: number) => n.toLocaleString("da-DK", { maximumFractionDigits: 1 });

const SYSTEM = `Du er en erfaren dansk arkitekt, der rådgiver private ejendomsinvestorer om ombygning af én bolig.
Du får boligens plantegning, som den er i dag (rum, mål, naboer, ydervægge), og et forslag i trin, som er beregnet i kode. Forslaget ændrer aldrig boligens ydervægge eller form.
Din opgave:
1) Vurder hvert trin: kan det lade sig gøre i netop denne plan? Afvis kun trin, der er urealistiske i planen, fx et værelse der kun kan nås gennem et andet værelse, et køkkenalrum hvor stuen så bliver gennemgangsrum til alle værelser, et bad uden mulighed for afløb, en opdeling der giver to rum uden vindue.
2) Skriv for hvert trin én kort, konkret sætning om hvorfor det giver mening i denne bolig, med rummenes navne og mål.
3) Skriv en overskrift på én sætning om, hvad forslaget gør for boligen.
Regler: Brug kun tal fra input. Opfind ingen beløb. Kort, professionelt dansk. Ingen "du", ingen spørgsmål, ingen udråbstegn.`;

const TOOL = {
  name: "forslag",
  description: "Arkitektens vurdering af forslaget.",
  input_schema: {
    type: "object",
    properties: {
      headline: { type: "string", description: "Én sætning, højst 20 ord." },
      steps: { type: "array", items: { type: "object", properties: { id: { type: "string" }, keep: { type: "boolean" }, why: { type: "string", description: "Én sætning, højst 25 ord." } }, required: ["id", "keep", "why"] } },
    },
    required: ["headline", "steps"],
  },
};

/** POST: the AI architect reads the code-built proposal against today's plan. Cached on the project by plan hash. */
export async function POST(_: NextRequest, { params }: { params: { id: string } }) {
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false }, { status: 403 });
  const p = await getProject(v, params.id);
  if (!p) return NextResponse.json({ ok: false }, { status: 404 });
  const hash = proposalHash(p);
  if (p.proposal?.hash === hash) return NextResponse.json({ ok: true, review: p.proposal, cached: true });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ ok: false, error: "AI er ikke slået til på serveren." }, { status: 503 });
  const before = p.plan.before;
  if (!before?.rooms.length) return NextResponse.json({ ok: false, error: "Tegn plantegningen først." }, { status: 400 });
  const prices = priceList((await readPrices()).overrides);
  const pr = buildProposal(p, prices);
  if (!pr?.steps.length) return NextResponse.json({ ok: false, error: "Der er ingen trin at vurdere." }, { status: 400 });

  const outer = outerWall(before);
  const walls = innerWalls(before);
  const name = (id: string) => before.rooms.find((r) => r.id === id)?.name ?? "?";
  const plan = before.rooms.map((r) => {
    const nb = walls.filter((w) => w.rooms.includes(r.id)).map((w) => `${name(w.rooms.find((x) => x !== r.id)!)} (${num(w.length)} m væg${before.bearing[w.key] ? `, bærende: ${before.bearing[w.key]}` : ""})`);
    return `- ${r.name} (${ROOM_LABEL[r.kind]}): ${num(roomArea(r))} m², bredde ${num(minDim(r))} m, ydervæg ${num(outer.get(r.id) ?? 0)} m. Naboer: ${nb.join(", ") || "ingen"}`;
  }).join("\n");
  const user = [
    `BOLIG: ${p.listing.type}, ${p.listing.area ?? p.bbr?.area ?? "?"} m², opført ${p.bbr?.yearBuilt ?? p.listing.yearBuilt ?? "ukendt"}, stand: ${p.condition}.`,
    `PLANTEGNING I DAG:\n${plan}`,
    `FORSLAG (i rækkefølge):\n${pr.steps.map((s) => `- id ${s.id}: ${s.title}. Koster ${tk(s.cost)}, løfter værdien ${tk(s.value)}. ${s.why} ${s.flags.join(" ")}`).join("\n")}`,
    `I ALT: koster ${tk(pr.total.cost)}, løfter værdien ${tk(pr.total.value)}.`,
  ].join("\n\n");

  const out = (await structured(SYSTEM, user, TOOL, 900)) as { headline?: string; steps?: { id?: string; keep?: boolean; why?: string }[] } | null;
  if (!out?.headline) return NextResponse.json({ ok: false, error: "Arkitekten svarede ikke. Prøv igen om lidt." }, { status: 502 });
  const ids = new Set(pr.steps.map((s) => s.id));
  const clip = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  const review: ProposalReview = {
    hash, at: new Date().toISOString(), headline: clip(out.headline, 200),
    notes: Object.fromEntries((out.steps ?? []).filter((s) => s.id && ids.has(s.id) && s.why).map((s) => [s.id!, clip(s.why, 240)])),
    drop: (out.steps ?? []).filter((s) => s.id && ids.has(s.id) && s.keep === false).map((s) => s.id!),
  };
  return NextResponse.json({ ok: true, review });
}
