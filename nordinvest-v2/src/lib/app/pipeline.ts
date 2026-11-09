"use client";

import { createClient } from "@/lib/supabase/client";
import { EMPTY_MAPPE, type Mappe, type Stage } from "@/lib/mappe/checklist";
import type { Hit } from "./agents";

/*
 * Turns a listing from the Deal-motor or a search agent into a BRRRR project
 * (import, BBR, comparable sales, rent level). Returns the new project's id.
 */
export async function saveHitToPipeline(h: Hit, _stage?: Stage, _from?: string): Promise<string | null> {
  void _stage; void _from;
  const r = await fetch("/api/projekter", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: h.url }) }).catch(() => null);
  const j = (await r?.json().catch(() => null)) as { ok?: boolean; id?: string } | null;
  return j?.ok && j.id ? j.id : null;
}

export async function addTaskToRow(rowId: string, task: import("@/lib/mappe/checklist").Task, logText: string): Promise<boolean> {
  const supabase = createClient();
  if (!supabase) return false;
  const { data } = await supabase.from("analyses").select("property_data").eq("id", rowId).single();
  if (!data) return false;
  const pd = (data.property_data ?? {}) as Record<string, unknown>;
  const m: Mappe = { ...EMPTY_MAPPE, ...((pd.mappe as Mappe | undefined) ?? {}) };
  const next: Mappe = { ...m, tasks: [...(m.tasks ?? []), task], log: [{ at: new Date().toISOString(), text: logText, kind: "aftale" as const }, ...(m.log ?? [])].slice(0, 200), updatedAt: new Date().toISOString() };
  const { error } = await supabase.from("analyses").update({ property_data: { ...pd, mappe: next } }).eq("id", rowId);
  return !error;
}
