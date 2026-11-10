import { NextResponse } from "next/server";
import { aiJson } from "@/lib/ai-json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Which AI model answers right now. One tiny call at most every 30 minutes per server instance. */
let last: { at: number; body: unknown } | null = null;

export async function GET() {
  if (last && Date.now() - last.at < 30 * 60_000) return NextResponse.json(last.body);
  const r = await aiJson<{ ok?: boolean }>("Du er en test.", 'Svar med {"ok": true}', { maxTokens: 20, timeoutMs: 15_000 });
  const body = r.data ? { ok: true, source: r.source } : { ok: false, errors: r.errors };
  last = { at: Date.now(), body };
  return NextResponse.json(body);
}
