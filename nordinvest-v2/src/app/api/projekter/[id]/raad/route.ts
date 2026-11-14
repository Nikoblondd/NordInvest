import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { getProject, readPrices } from "@/lib/brrrr/store";
import { priceList, type Selection } from "@/lib/brrrr/renovation";
import { renoAdvice, adviceHash } from "@/lib/brrrr/reno-advice";
import { derive } from "@/lib/brrrr/model";
import { roomArea, ROOM_LABEL } from "@/lib/brrrr/floorplan";
import { aiJson } from "@/lib/ai-json";
import type { Advice } from "@/lib/brrrr/project";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const tk = (n: number) => `${Math.round(n / 1000).toLocaleString("da-DK")}.000 kr`;
const num = (n: number) => n.toLocaleString("da-DK", { maximumFractionDigits: 1 });

const SYSTEM = `Du er en erfaren dansk boliginvestor og byggerådgiver. Du rådgiver en privat investor om, hvilken renovering der giver mere værdi, end den koster.
Udgangspunktet er hårdt: de fleste renoveringer giver ikke kronen igen ved et salg. Sig det ærligt, også når svaret er "renovér ikke".
Du får boligens fakta og en tabel, hvor hvert arbejde allerede er regnet igennem: pris, hvor meget det lægger på salgsprisen, og hvor meget det lægger på lejen. Tallene er rigtige. Brug dem.
Opgave:
1. "take": 1-2 sætninger med konklusionen for netop denne bolig. Skal investoren renovere fuldt, delvist, kun opfriske, eller lade være og bruge pengene på at byde lavere?
2. "why": for hvert arbejde i tabellen (brug nøglen): én kort sætning om, hvorfor det bør med eller ej, ud fra tallene og boligen (alder, stand, område, type). Nævn gerne en billigere variant (fx nye låger og bordplade i stedet for nyt køkken, male fliser i stedet for nyt bad), hvis den giver mening.
3. "ideas": højst 3 andre måder at skabe værdi i netop denne bolig, som tabellen ikke dækker. Kun ting, der passer til boligens type, størrelse og rum. Fx et værelse mere ved at dele et stort rum, energiforbedring der løfter energimærket, at udleje en del separat, eller at forhandle prisen ned. Ingen idéer, der kræver ny byggetilladelse, medmindre du siger det.
4. "warning": én sætning, hvis der er noget investoren skal tjekke først (fx installationer i et hus fra før 1970), ellers null.
Regler:
- Almindeligt, professionelt dansk. Korte sætninger. Skriv "I", ikke "du".
- Ingen nye beløb, procenter eller arealer, der ikke står i input.
- Ingen fyldord og intet AI-sprog. Undgå "potentiale", "optimere", "løfte", "attraktiv", "værdiskabende", "oplagt", "spændende".
Svar kun med JSON: {"take": "...", "why": {"<nøgle>": "..."}, "ideas": [{"title": "...", "why": "..."}], "warning": "..." | null}`;

/** POST { selection }: a written assessment of the renovation, grounded in the computed numbers. One call, cached by the page. */
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false }, { status: 403 });
  const stored = await getProject(v, params.id);
  if (!stored) return NextResponse.json({ ok: false }, { status: 404 });
  // The page sends its current choices (the last edit may not be saved yet).
  const body = (await req.json().catch(() => ({}))) as { selection?: Selection };
  const sel = body.selection && typeof body.selection.rooms === "object" && typeof body.selection.home === "object" ? body.selection : stored.selection;
  const p = { ...stored, selection: sel };
  const prices = priceList((await readPrices()).overrides);
  const a = renoAdvice(p, prices);
  const d = derive(p, prices);
  if (!a || !d.value) return NextResponse.json({ ok: false, error: "Boligen mangler en markedsværdi (trin 1), så værdien af renoveringen kan ikke regnes." }, { status: 400 });

  const plan = (d.after.rooms.length ? d.after : d.before).rooms.map((r) => `- ${r.name} (${ROOM_LABEL[r.kind]}): ${num(roomArea(r))} m²`).join("\n");
  const row = (i: (typeof a.items)[number]) => `- ${i.key} (${i.label}, ${i.chosen ? "valgt" : "ikke valgt"}): koster ${tk(i.cost)}, lægger ${tk(i.value)} på salgsprisen${i.rent ? `, ${i.rent} kr/md. mere i leje` : ""}. ${i.verdict === "salg" ? "Betaler sig ved salg." : i.verdict === "leje" ? `Betaler sig via lejen på ca. ${Math.round(i.payback ?? 0)} år.` : "Betaler sig ikke."}`;
  const user = [
    `BOLIG: ${p.listing.type}, ${d.area ?? "?"} m², bygget ${p.bbr?.yearBuilt ?? p.listing.yearBuilt ?? "ukendt år"}, ${p.listing.zip} ${p.listing.city}. Stand: ${p.condition}. Energimærke: ${p.listing.energyLabel ?? "ukendt"}. Udbudspris: ${p.listing.price ? tk(p.listing.price) : "ukendt"}.`,
    `VÆRDI: som den står ca. ${tk(a.asIs)}. Fuldt renoveret ca. ${tk(d.value.full.mid)}. Leje: ${d.rent.after ? `ca. ${d.rent.after.mid} kr/md. efter planen` : "lejen kan ikke følge renoveringen her (lejeregler) eller er ukendt"}.`,
    `RUM:\n${plan}`,
    p.renoText ? `INVESTORENS EGEN BESKRIVELSE: "${p.renoText.slice(0, 400)}"` : "",
    `ARBEJDER:\n${a.items.map(row).join("\n")}`,
    `HELE PLANEN: koster ${tk(a.plan.cost)} inkl. uforudset, lægger ${tk(a.plan.value)} på salgsprisen.`,
    a.layout.length ? `OMBYGNINGER DER BETALER SIG:\n${a.layout.map((l) => `- ${l.title}: koster ${tk(l.cost)}, lægger ${tk(l.value)} på.`).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");

  const ai = await aiJson<{ take?: string; why?: Record<string, string>; ideas?: { title?: string; why?: string }[]; warning?: string | null }>(SYSTEM, user, { maxTokens: 1100 });
  if (!ai.data?.take) console.error("raad: no answer", ai.errors);
  if (!ai.data?.take) return NextResponse.json({ ok: false, error: "Der kom ikke noget svar. Prøv igen om lidt." }, { status: 502 });
  const clip = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  const keys = new Set(a.items.map((i) => i.key));
  const advice: Advice = {
    hash: adviceHash(a),
    at: new Date().toISOString(),
    take: clip(ai.data.take, 360),
    why: Object.fromEntries(Object.entries(ai.data.why ?? {}).filter(([k, s]) => keys.has(k) && s).map(([k, s]) => [k, clip(s, 260)])),
    ideas: (ai.data.ideas ?? []).filter((x) => x?.title).slice(0, 3).map((x) => ({ title: clip(x.title, 90), why: clip(x.why, 260) })),
    warning: ai.data.warning ? clip(ai.data.warning, 240) : null,
    source: ai.source,
  };
  return NextResponse.json({ ok: true, advice });
}
