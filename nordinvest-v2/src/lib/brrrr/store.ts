/*
 * Server-only storage for projects and the shared price list. One JSON
 * document per project, plus an index for the list page. A project is visible
 * to its owner, and to every member when it is marked shared. Writes carry the
 * version they were based on, so two people editing at once never silently
 * overwrite each other.
 */
import { randomUUID } from "node:crypto";
import { deleteBlob, deleteDoc, readDoc, writeDoc } from "@/lib/app/store";
import type { Project, ProjectStats, ProjectSummary } from "./project";

const INDEX = "projects/index";
const path = (id: string) => `projects/${id}`;
const validId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);
/** The one floor-plan image a member uploaded to a project (overwritten on each upload). */
export const planImagePath = (id: string) => `projects/${id}-plan.img`;
/** The member's own room photo. */
export const photoPath = (id: string, fid: string) => `projects/${id}-foto-${fid}.img`;

export type Viewer = { id: string; name: string; member: boolean };

export const canSee = (v: Viewer, p: Pick<Project, "owner" | "shared" | "draft">) => p.owner === v.id || (!p.draft && p.shared && v.member);

/** Unsaved analyses are removed after this many days without an edit. */
export const DRAFT_DAYS = 14;

/** Only finite numbers within sane bounds get into the shared index. */
export function cleanStats(x: unknown): ProjectStats | null {
  const o = x as Record<string, unknown> | null;
  if (!o || typeof o !== "object") return null;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e10 ? Math.round(v) : null);
  return { value: n(o.value), renovation: n(o.renovation) ?? 0, peakCash: n(o.peakCash), cashLeft: n(o.cashLeft), cashflow: n(o.cashflow), equityCreated: n(o.equityCreated) };
}

export function summary(p: Project, verdict: string | null = null, stats: ProjectStats | null = null): ProjectSummary {
  return { stats, ...(p.draft ? { draft: true } : {}), id: p.id, owner: p.owner, ownerName: p.ownerName, shared: p.shared, title: p.title, updatedAt: p.updatedAt, updatedBy: p.updatedBy,
    address: p.listing.address, price: p.listing.price, image: p.listing.images[0] ?? null, verdict };
}

/** Saved projects (the default), or only the viewer's own unsaved drafts. */
export async function listProjects(v: Viewer, opts: { drafts?: boolean } = {}): Promise<ProjectSummary[]> {
  const all = (await readDoc<ProjectSummary[]>(INDEX)) ?? [];
  return all.filter((p) => canSee(v, p) && !!p.draft === !!opts.drafts).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

/**
 * Delete drafts nobody has touched for DRAFT_DAYS (the project, its uploaded
 * plan image and its index entry). Runs when the list page opens, so no cron;
 * at most `max` per run.
 */
export async function pruneDrafts(max = 20): Promise<number> {
  const all = (await readDoc<ProjectSummary[]>(INDEX)) ?? [];
  const cutoff = new Date(Date.now() - DRAFT_DAYS * 86_400_000).toISOString();
  const old = all.filter((x) => x.draft && x.updatedAt < cutoff).slice(0, max);
  if (!old.length) return 0;
  await Promise.all(old.map(async (x) => {
    if (!(await deleteDoc(path(x.id)))) await writeDoc(path(x.id), { deleted: true });
    await deleteBlob(planImagePath(x.id));
  }));
  await removeFromIndex(new Set(old.map((x) => x.id)));
  return old.length;
}

export async function getProject(v: Viewer, id: string): Promise<Project | null> {
  if (!validId(id)) return null;
  const p = await readDoc<Project>(path(id));
  return p && canSee(v, p) ? p : null;
}

async function upsertIndex(s: ProjectSummary | null, removeId?: string) {
  const all = (await readDoc<ProjectSummary[]>(INDEX)) ?? [];
  const next = all.filter((x) => x.id !== (s?.id ?? removeId));
  if (s) next.push(s);
  await writeDoc(INDEX, next);
}

/**
 * Take ids out of the index and make sure they stay out. The index is one file
 * that every save rewrites, so a save or delete running at the same moment can
 * write back an older copy with the id still in it. Read it back after writing
 * and repeat until the ids are gone (a few tries at most).
 */
async function removeFromIndex(ids: Set<string>) {
  for (let i = 0; i < 4; i++) {
    const all = (await readDoc<ProjectSummary[]>(INDEX)) ?? [];
    if (!all.some((x) => ids.has(x.id))) return;
    if (i > 0) await new Promise((r) => setTimeout(r, 150 * i));
    const fresh = i > 0 ? ((await readDoc<ProjectSummary[]>(INDEX)) ?? []) : all;
    await writeDoc(INDEX, fresh.filter((x) => !ids.has(x.id)));
  }
}

/**
 * Projects saved before the list showed key figures have none: compute them once
 * (at most `max` per page view) and write them into the index, so this runs only
 * until every old project has its figures.
 */
export async function backfillStats(list: ProjectSummary[], compute: (p: Project) => ProjectStats, max = 15): Promise<ProjectSummary[]> {
  const todo = list.filter((x) => x.stats === undefined).slice(0, max);
  if (!todo.length) return list;
  const got = new Map<string, ProjectStats | null>();
  await Promise.all(todo.map(async (x) => {
    const p = await readDoc<Project>(path(x.id));
    got.set(x.id, p && p.listing ? compute(p) : null);
  }));
  const all = (await readDoc<ProjectSummary[]>(INDEX)) ?? [];
  await writeDoc(INDEX, all.map((x) => (got.has(x.id) ? { ...x, stats: got.get(x.id) ?? null } : x)));
  return list.map((x) => (got.has(x.id) ? { ...x, stats: got.get(x.id) ?? null } : x));
}

export const newProjectId = () => randomUUID();

export async function createProject(p: Project): Promise<boolean> {
  const ok = await writeDoc(path(p.id), p);
  if (ok) await upsertIndex(summary(p));
  return ok;
}

export type SaveResult = { ok: true; project: Project } | { ok: false; status: 403 | 404 | 409 | 500; current?: Project };

/** Save with an optimistic lock: `baseVersion` must be the stored version. Only the owner may change `shared`. */
export async function saveProject(v: Viewer, next: Project, baseVersion: number, verdict: string | null = null, stats: ProjectStats | null = null): Promise<SaveResult> {
  const cur = await readDoc<Project>(path(next.id));
  if (!cur) return { ok: false, status: 404 };
  if (!canSee(v, cur)) return { ok: false, status: 403 };
  // A newer version written by this same member (a second tab, two saves crossing) is not a conflict:
  // the member's latest edit wins. Only another person's edit stops the save and asks.
  const mine = cur.updatedById ? cur.updatedById === v.id : cur.owner === v.id && cur.updatedBy === v.name;
  if (cur.version !== baseVersion && !mine) return { ok: false, status: 409, current: cur };
  const saved: Project = {
    ...next,
    id: cur.id, owner: cur.owner, ownerName: cur.ownerName, createdAt: cur.createdAt,
    shared: cur.owner === v.id ? next.shared : cur.shared,
    draft: cur.draft && cur.owner === v.id && next.draft === false ? false : cur.draft,
    version: cur.version + 1, updatedAt: new Date().toISOString(), updatedBy: v.name, updatedById: v.id,
  };
  if (!(await writeDoc(path(saved.id), saved))) return { ok: false, status: 500 };
  // Deleted while this save was on its way: undo the write instead of bringing it back.
  const still = await readDoc<Project>(path(saved.id));
  if (!still || !(still as Partial<Project>).id) { await deleteDoc(path(saved.id)); return { ok: false, status: 404 }; }
  await upsertIndex(summary(saved, verdict, stats));
  return { ok: true, project: saved };
}

export async function deleteProject(v: Viewer, id: string): Promise<boolean> {
  if (!validId(id)) return false;
  const cur = await readDoc<Project>(path(id));
  if (!cur || !cur.id) {
    // The file is already gone but the list still shows it (an earlier delete that lost its index write).
    // The owner may clear it from the list; without this it could never be deleted.
    const entry = ((await readDoc<ProjectSummary[]>(INDEX)) ?? []).find((x) => x.id === id);
    if (!entry || entry.owner !== v.id) return false;
    await Promise.all([deleteDoc(path(id)), deleteBlob(planImagePath(id)), removeFromIndex(new Set([id]))]);
    return true;
  }
  if (cur.owner !== v.id) return false;
  // Remove the file for good (an empty doc still hides it if storage refuses), the plan image and the index entry, side by side.
  await Promise.all([
    deleteDoc(path(id)).then((ok) => ok || writeDoc(path(id), { deleted: true })),
    deleteBlob(planImagePath(id)),
    ...(cur.photos ?? []).map((ph) => deleteBlob(photoPath(id, ph.id))),
    removeFromIndex(new Set([id])),
  ]);
  return true;
}

/** The shared price list: overrides of the standard prices, kr. Shared by both partners. */
export async function readPrices(): Promise<{ overrides: Record<string, number>; updatedBy: string | null; updatedAt: string | null }> {
  return (await readDoc<{ overrides: Record<string, number>; updatedBy: string | null; updatedAt: string | null }>("team/prisliste")) ?? { overrides: {}, updatedBy: null, updatedAt: null };
}
export async function writePrices(v: Viewer, overrides: Record<string, number>) {
  return writeDoc("team/prisliste", { overrides, updatedBy: v.name, updatedAt: new Date().toISOString() });
}
