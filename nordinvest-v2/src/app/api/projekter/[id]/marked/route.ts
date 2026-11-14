import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { getProject } from "@/lib/brrrr/store";
import { homeArea } from "@/lib/brrrr/model";
import { FLIP_TYPE, snapshot } from "@/lib/brrrr/market";
import { getFlipMarket } from "@/lib/flip/market";

export const dynamic = "force-dynamic";

/** GET: renovated, ordinary and run-down homes for sale in the project's postnummer. Free (Boligsiden), cached 6 h by Next. */
export async function GET(_: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false }, { status: 403 });
  const p = await getProject(v, params.id);
  if (!p) return NextResponse.json({ ok: false }, { status: 404 });
  const { area } = homeArea(p);
  const type = FLIP_TYPE[p.listing.type];
  if (!type || !area || !p.listing.zip) return NextResponse.json({ ok: false, error: "Boligtype, areal eller postnummer mangler." });
  const m = await getFlipMarket(p.listing.zip, type, area, p.bbr?.yearBuilt ?? p.listing.yearBuilt ?? null);
  if (!m.ok) return NextResponse.json({ ok: false, error: m.reason === "no_matches" ? "Ingen sammenlignelige boliger til salg i postnummeret lige nu." : "Boligsiden svarede ikke. Prøv igen om lidt." });
  // The home itself is for sale too: it never counts as its own comparable.
  const self = (p.listing.address ?? "").toLowerCase().replace(/\s+/g, " ");
  const comps = m.comps.filter((c) => !c.address || !(self === c.address.toLowerCase() || self.startsWith(`${c.address.toLowerCase()},`) || self.startsWith(`${c.address.toLowerCase()} `)));
  return NextResponse.json({ ok: true, market: snapshot({ ...m, comps, sample: comps.length }, area) });
}
