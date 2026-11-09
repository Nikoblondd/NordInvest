/*
 * Server-only storage for projects and the shared price list. One JSON
 * document per project, plus an index for the list page. A project is visible
 * to its owner, and to every member when it is marked shared. Writes carry the
 * version they were based on, so two people editing at once never silently
 * overwrite each other.
 */
import { randomUUID } from "node:crypto";
import { readDoc, writeDoc } from "@/lib/app/store";
import type { Project, ProjectSummary } from "./project";

const INDEX = "projects/index";
const path = (id: string) => `projects/${id}`;
const validId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

export type Viewer = { id: string; name: string; member: boolean };

export const canSee = (v: Viewer, p: Pick<Project, "owner" | "shared">) => p.owner === v.id || (p.shared && v.member);

export function summary(p: Project, verdict: string | null = null): ProjectSummary {
  return { id: p.id, owner: p.owner, ownerName: p.ownerName, shared: p.shared, title: p.title, updatedAt: p.updatedAt, updatedBy: p.updatedBy,
    address: p.listing.address, price: p.listing.price, image: p.listing.images[0] ?? null, verdict };
}

export async function listProjects(v: Viewer): Promise<ProjectSummary[]> {
  const all = (await readDoc<ProjectSummary[]>(INDEX)) ?? [];
  return all.filter((p) => canSee(v, p)).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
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

export const newProjectId = () => randomUUID();

export async function createProject(p: Project): Promise<boolean> {
  const ok = await writeDoc(path(p.id), p);
  if (ok) await upsertIndex(summary(p));
  return ok;
}

export type SaveResult = { ok: true; project: Project } | { ok: false; status: 403 | 404 | 409 | 500; current?: Project };

/** Save with an optimistic lock: `baseVersion` must be the stored version. Only the owner may change `shared`. */
export async function saveProject(v: Viewer, next: Project, baseVersion: number, verdict: string | null = null): Promise<SaveResult> {
  const cur = await readDoc<Project>(path(next.id));
  if (!cur) return { ok: false, status: 404 };
  if (!canSee(v, cur)) return { ok: false, status: 403 };
  if (cur.version !== baseVersion) return { ok: false, status: 409, current: cur };
  const saved: Project = {
    ...next,
    id: cur.id, owner: cur.owner, ownerName: cur.ownerName, createdAt: cur.createdAt,
    shared: cur.owner === v.id ? next.shared : cur.shared,
    version: cur.version + 1, updatedAt: new Date().toISOString(), updatedBy: v.name,
  };
  if (!(await writeDoc(path(saved.id), saved))) return { ok: false, status: 500 };
  await upsertIndex(summary(saved, verdict));
  return { ok: true, project: saved };
}

export async function deleteProject(v: Viewer, id: string): Promise<boolean> {
  const cur = await readDoc<Project>(path(id));
  if (!cur || cur.owner !== v.id) return false;
  // Storage has no delete through this helper; an empty doc plus removal from the index hides it.
  await writeDoc(path(id), { deleted: true });
  await upsertIndex(null, id);
  return true;
}

/** The shared price list: overrides of the standard prices, kr. Shared by both partners. */
export async function readPrices(): Promise<{ overrides: Record<string, number>; updatedBy: string | null; updatedAt: string | null }> {
  return (await readDoc<{ overrides: Record<string, number>; updatedBy: string | null; updatedAt: string | null }>("team/prisliste")) ?? { overrides: {}, updatedBy: null, updatedAt: null };
}
export async function writePrices(v: Viewer, overrides: Record<string, number>) {
  return writeDoc("team/prisliste", { overrides, updatedBy: v.name, updatedAt: new Date().toISOString() });
}
