/*
 * Server-only per-member storage for the app's own records (search agents,
 * calendar events), kept as one private JSON file per member and kind in the
 * Supabase Storage bucket `member-data`. Only the service role can read it;
 * every route that uses this checks the member first and only ever passes the
 * signed-in member's own id.
 */

import { DEV_LOCAL, devList, devRead, devWrite } from "./dev-local";

const BUCKET = "member-data";
const URL_ = () => process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const KEY = () => process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const h = (json = false) => ({ Authorization: `Bearer ${KEY()}`, apikey: KEY(), ...(json ? { "Content-Type": "application/json" } : {}) });

export type Kind = "agents" | "events" | "boligkoeb";
const path = (kind: Kind, userId: string) => `${kind}/${userId}.json`;
const validId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

let bucketReady = false;
async function ensureBucket() {
  if (bucketReady || !URL_() || !KEY()) return;
  const r = await fetch(`${URL_()}/storage/v1/bucket/${BUCKET}`, { headers: h(), cache: "no-store" }).catch(() => null);
  if (!r?.ok) {
    await fetch(`${URL_()}/storage/v1/bucket`, { method: "POST", headers: h(true), body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }) }).catch(() => null);
  }
  bucketReady = true;
}

export async function readStore<T>(kind: Kind, userId: string): Promise<T[]> {
  if (DEV_LOCAL) { const d = await devRead<T[]>(`${kind}/${userId}`); return Array.isArray(d) ? d : []; }
  if (!validId(userId) || !URL_() || !KEY()) return [];
  const r = await fetch(`${URL_()}/storage/v1/object/${BUCKET}/${path(kind, userId)}`, { headers: h(), cache: "no-store" }).catch(() => null);
  if (!r?.ok) return [];
  const data = await r.json().catch(() => null);
  return Array.isArray(data) ? (data as T[]) : [];
}

export async function writeStore<T>(kind: Kind, userId: string, rows: T[]): Promise<boolean> {
  if (DEV_LOCAL) return devWrite(`${kind}/${userId}`, rows);
  if (!validId(userId) || !URL_() || !KEY()) return false;
  await ensureBucket();
  const r = await fetch(`${URL_()}/storage/v1/object/${BUCKET}/${path(kind, userId)}`, {
    method: "POST",
    headers: { ...h(true), "x-upsert": "true", "cache-control": "no-cache" },
    body: JSON.stringify(rows),
  }).catch(() => null);
  return !!r?.ok;
}

/** Every member id that has a file of this kind (for the scheduled jobs). */
export async function storeOwners(kind: Kind): Promise<string[]> {
  if (DEV_LOCAL) return (await devList(kind)).filter(validId);
  if (!URL_() || !KEY()) return [];
  const out: string[] = [];
  for (let offset = 0; offset < 20000; offset += 1000) {
    const r = await fetch(`${URL_()}/storage/v1/object/list/${BUCKET}`, {
      method: "POST", headers: h(true), cache: "no-store",
      body: JSON.stringify({ prefix: `${kind}/`, limit: 1000, offset, sortBy: { column: "name", order: "asc" } }),
    }).catch(() => null);
    if (!r?.ok) break;
    const files = (await r.json()) as { name: string }[];
    out.push(...files.map((f) => f.name.replace(/\.json$/, "")).filter(validId));
    if (files.length < 1000) break;
  }
  return out;
}

/** A shared cached JSON document (not per member), e.g. area news per kommune. */
export async function readCache<T>(name: string, maxAgeMs: number): Promise<T | null> {
  if (DEV_LOCAL) { const d = await devRead<{ at: number; data: T }>(`cache/${name}`); return d && Date.now() - d.at < maxAgeMs ? d.data : null; }
  if (!/^[a-z0-9-]+$/.test(name) || !URL_() || !KEY()) return null;
  const r = await fetch(`${URL_()}/storage/v1/object/${BUCKET}/cache/${name}.json`, { headers: h(), cache: "no-store" }).catch(() => null);
  if (!r?.ok) return null;
  const d = (await r.json().catch(() => null)) as { at: number; data: T } | null;
  return d && Date.now() - d.at < maxAgeMs ? d.data : null;
}

export async function writeCache<T>(name: string, data: T): Promise<void> {
  if (DEV_LOCAL) { await devWrite(`cache/${name}`, { at: Date.now(), data }); return; }
  if (!/^[a-z0-9-]+$/.test(name) || !URL_() || !KEY()) return;
  await ensureBucket();
  await fetch(`${URL_()}/storage/v1/object/${BUCKET}/cache/${name}.json`, {
    method: "POST", headers: { ...h(true), "x-upsert": "true", "cache-control": "no-cache" }, body: JSON.stringify({ at: Date.now(), data }),
  }).catch(() => null);
}

/** A private JSON document at a fixed path in the bucket (share links and the like). Server only. */
export async function readDoc<T>(path: string): Promise<T | null> {
  if (DEV_LOCAL) return /^[a-z0-9-]+\/[A-Za-z0-9_-]+$/.test(path) ? devRead<T>(path) : null;
  if (!/^[a-z0-9-]+\/[A-Za-z0-9_-]+$/.test(path) || !URL_() || !KEY()) return null;
  // Never a cached copy: a stale read made a fresh save look like someone else's edit (409).
  const r = await fetch(`${URL_()}/storage/v1/object/${BUCKET}/${path}.json?fresh=${Date.now()}`, { headers: { ...h(), "cache-control": "no-cache", pragma: "no-cache" }, cache: "no-store" }).catch(() => null);
  return r?.ok ? ((await r.json().catch(() => null)) as T | null) : null;
}

/** Remove a document for good (frees the storage). False when it could not be removed. */
export async function deleteDoc(path: string): Promise<boolean> {
  if (!/^[a-z0-9-]+\/[A-Za-z0-9_-]+$/.test(path)) return false;
  if (DEV_LOCAL) return devWrite(path, null);
  if (!URL_() || !KEY()) return false;
  const r = await fetch(`${URL_()}/storage/v1/object/${BUCKET}`, {
    method: "DELETE", headers: h(true), body: JSON.stringify({ prefixes: [`${path}.json`] }),
  }).catch(() => null);
  return !!r?.ok;
}

export async function writeDoc<T>(path: string, data: T): Promise<boolean> {
  if (DEV_LOCAL) return /^[a-z0-9-]+\/[A-Za-z0-9_-]+$/.test(path) ? devWrite(path, data) : false;
  if (!/^[a-z0-9-]+\/[A-Za-z0-9_-]+$/.test(path) || !URL_() || !KEY()) return false;
  await ensureBucket();
  const r = await fetch(`${URL_()}/storage/v1/object/${BUCKET}/${path}.json`, {
    method: "POST", headers: { ...h(true), "x-upsert": "true", "cache-control": "no-cache" }, body: JSON.stringify(data),
  }).catch(() => null);
  return !!r?.ok;
}

/**
 * A private binary file (an uploaded image) next to the JSON documents. One
 * fixed path per thing, overwritten on each upload, so storage never grows by
 * re-uploading. Server only.
 */
const blobPath = (p: string) => /^[a-z0-9-]+\/[A-Za-z0-9_-]+\.img$/.test(p);

export async function writeBlob(path: string, bytes: ArrayBuffer, type: string): Promise<boolean> {
  if (!blobPath(path)) return false;
  if (DEV_LOCAL) return devWrite(path.replace(/\.img$/, "-img"), { type, b64: Buffer.from(bytes).toString("base64") });
  if (!URL_() || !KEY()) return false;
  await ensureBucket();
  const r = await fetch(`${URL_()}/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST", headers: { ...h(), "content-type": type, "x-upsert": "true", "cache-control": "no-cache" }, body: bytes,
  }).catch(() => null);
  return !!r?.ok;
}

export async function readBlob(path: string): Promise<{ bytes: ArrayBuffer; type: string } | null> {
  if (!blobPath(path)) return null;
  if (DEV_LOCAL) {
    const d = await devRead<{ type: string; b64: string } | null>(path.replace(/\.img$/, "-img"));
    if (!d?.b64) return null;
    const b = Buffer.from(d.b64, "base64");
    return { bytes: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, type: d.type };
  }
  if (!URL_() || !KEY()) return null;
  const r = await fetch(`${URL_()}/storage/v1/object/${BUCKET}/${path}`, { headers: h(), cache: "no-store" }).catch(() => null);
  if (!r?.ok) return null;
  return { bytes: await r.arrayBuffer(), type: r.headers.get("content-type") ?? "image/jpeg" };
}

export async function deleteBlob(path: string): Promise<boolean> {
  if (!blobPath(path)) return false;
  if (DEV_LOCAL) return devWrite(path.replace(/\.img$/, "-img"), null);
  if (!URL_() || !KEY()) return false;
  const r = await fetch(`${URL_()}/storage/v1/object/${BUCKET}`, { method: "DELETE", headers: h(true), body: JSON.stringify({ prefixes: [path] }) }).catch(() => null);
  return !!r?.ok;
}
