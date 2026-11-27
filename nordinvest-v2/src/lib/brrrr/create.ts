/*
 * "Opret projekt" exactly once per member and link. A double click, a reload while the import runs
 * or a retry after a dropped connection all land on the same project instead of making a copy.
 * A small marker document per member + link says which project the link became (or is becoming).
 */
import { createHash } from "node:crypto";

type Marker = { id: string; at: number; done: boolean };
export type Built<P> = { ok: true; project: P } | { ok: false; error: string; status: number };
export type CreateDeps<P> = {
  read: (path: string) => Promise<Marker | null>;
  write: (path: string, m: Marker) => Promise<boolean>;
  del: (path: string) => Promise<unknown>;
  exists: (id: string) => Promise<boolean>;
  build: (id: string) => Promise<Built<P>>;
  save: (p: P) => Promise<boolean>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};
export type Created = { ok: true; id: string; reused: boolean } | { ok: false; error: string; status: number };

const REUSE_MS = 10 * 60_000; // the same link within 10 minutes is the same project
const RUNNING_MS = 65_000; // an import still running: the route is stopped at 60 s, so an older marker is a dead run

/** Tracking and fragments do not make another listing. */
export function sameLink(url: string): string {
  try {
    const u = new URL(url.trim());
    u.hash = "";
    for (const k of Array.from(u.searchParams.keys())) if (/^(utm_|fbclid|gclid|ref$|source$)/i.test(k)) u.searchParams.delete(k);
    return `${u.host.toLowerCase().replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}${u.search}`;
  } catch { return url.trim(); }
}

export const markerPath = (owner: string, url: string) => `projects/creating/${createHash("sha256").update(`${owner}\n${sameLink(url)}`).digest("hex").slice(0, 32)}`;

export async function createOnce<P>(owner: string, url: string, newId: () => string, deps: CreateDeps<P>): Promise<Created> {
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const key = markerPath(owner, url);

  /** Wait for another request's import of the same link; its project, or null to make our own. */
  const waitFor = async (m: Marker): Promise<string | null> => {
    let cur: Marker | null = m;
    while (cur && !cur.done && now() - cur.at < RUNNING_MS) {
      await sleep(1500);
      cur = await deps.read(key);
    }
    return cur?.done && cur.id === m.id && (await deps.exists(cur.id)) ? cur.id : null;
  };

  const prev = await deps.read(key);
  if (prev && now() - prev.at < REUSE_MS) {
    if (prev.done && (await deps.exists(prev.id))) return { ok: true, id: prev.id, reused: true };
    if (!prev.done) { const id = await waitFor(prev); if (id) return { ok: true, id, reused: true }; }
  }

  const id = newId();
  const at = now();
  await deps.write(key, { id, at, done: false });
  // Two requests at the same moment: the marker that stuck decides, the other one waits for it.
  await sleep(300);
  const won = await deps.read(key);
  if (won && won.id !== id) {
    const other = await waitFor(won);
    if (other) return { ok: true, id: other, reused: true };
  }

  const built = await deps.build(id).catch((e: unknown): Built<P> => ({ ok: false, error: String(e), status: 500 }));
  if (!built.ok) { await deps.del(key); return built; }
  if (!(await deps.save(built.project))) { await deps.del(key); return { ok: false, error: "Projektet kunne ikke gemmes. Prøv igen.", status: 500 }; }
  await deps.write(key, { id, at, done: true });
  return { ok: true, id, reused: false };
}
