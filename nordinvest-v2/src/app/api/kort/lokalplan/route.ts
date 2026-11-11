import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { readPlanNow, storedExtract, validPlanId, type LokalplanRecord } from "@/lib/lokalplan/extract";

export const dynamic = "force-dynamic";
// Reading a plan takes one to three minutes. Only POST on a plan that has never been read gets near this.
export const maxDuration = 300;

const body = (r: LokalplanRecord) => ({ ok: true, planId: r.planId, udtraek: r.udtraek, kilde: { doklink: r.doklink, sider: r.pages, laest: r.readAt, model: r.model } });

async function allowed(): Promise<boolean> {
  // The dev preview (/dev/kort) runs without a login; production always requires one.
  return !!(await viewer()) || process.env.NODE_ENV === "development";
}

/** GET ?planid=12189084 : the stored reading of a lokalplan, or `udtraek: null` when it has not been read. One small storage read, never a model call. */
export async function GET(req: NextRequest) {
  if (!(await allowed())) return NextResponse.json({ ok: false }, { status: 403 });
  const planId = req.nextUrl.searchParams.get("planid") ?? "";
  if (!validPlanId(planId)) return NextResponse.json({ ok: false, error: "planid" }, { status: 400 });
  const r = await storedExtract(planId);
  return NextResponse.json(r ? body(r) : { ok: true, planId, udtraek: null });
}

/**
 * POST { planid } : the stored reading, or read the plan now, store it and return it.
 * A stored plan is never read again. 202 with `iGang: true` when another request is reading the same plan.
 */
export async function POST(req: NextRequest) {
  if (!(await allowed())) return NextResponse.json({ ok: false }, { status: 403 });
  const j = (await req.json().catch(() => null)) as { planid?: unknown } | null;
  const planId = String(j?.planid ?? "");
  if (!validPlanId(planId)) return NextResponse.json({ ok: false, error: "planid" }, { status: 400 });
  const r = await readPlanNow(planId);
  if (r.status === "klar") return NextResponse.json(body(r.record));
  if (r.status === "i-gang") return NextResponse.json({ ok: true, planId, udtraek: null, iGang: true }, { status: 202 });
  return NextResponse.json({ ok: false, planId, error: r.error }, { status: 502 });
}
