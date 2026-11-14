import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { gateApi } from "@/lib/gate";
import { viewer } from "@/lib/brrrr/viewer";
import type { DocReview } from "@/lib/mappe/checklist";
import { summarize } from "@/lib/mappe/summary";
import { matchCase } from "@/lib/mappe/summary-ai";

/*
 * Due diligence across every document read in one case. Takes the reviews
 * already saved in the mappe (from /api/mappe/dokument), either sent in the
 * body or read from the member's own analysis row, and returns one prioritised
 * list of red flags, the contradictions between the documents, and the
 * investor's share by fordelingstal. Amounts, years and shares are computed in
 * code (lib/mappe/summary); the model only matches and explains. When no model
 * answers, the code-only grouping is returned, so there is always a result.
 * Nothing is stored here.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const num = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);

export async function POST(req: Request) {
  const denied = await gateApi(req);
  if (denied) return denied;
  const supabase = await createClient();
  // Members only (the same check as the project routes).
  if (!(await viewer())) return NextResponse.json({ ok: false, reason: "login" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  let docs: DocReview[] = Array.isArray(body?.docs) ? body.docs : [];
  if (!docs.length && typeof body?.id === "string" && supabase) {
    // Row-level security limits this to the member's own analyses.
    const { data } = await supabase.from("analyses").select("property_data").eq("id", body.id).maybeSingle();
    const saved = (data?.property_data as { mappe?: { docs?: DocReview[] } } | null)?.mappe?.docs;
    if (Array.isArray(saved)) docs = saved;
  }
  docs = docs.filter((d) => d && typeof d.id === "string" && (Array.isArray(d.facts) || Array.isArray(d.risks))).slice(0, 30);
  if (!docs.length) return NextResponse.json({ ok: false, reason: "no_docs" });

  const fordelingstal = { taeller: num(body?.fordelingstal?.taeller), naevner: num(body?.fordelingstal?.naevner) };
  const kind = body?.kind === "hus" ? "hus" : body?.kind === "lejlighed" ? "lejlighed" : null;
  const { match, source, errors } = body?.ai === false ? { match: null, source: null, errors: [] as string[] } : await matchCase(docs);
  const summary = summarize(docs, match, { fordelingstal, kind, matchedBy: source ?? undefined });
  return NextResponse.json({ ok: true, summary, ai: { source, errors } }, { headers: { "Cache-Control": "no-store" } });
}
