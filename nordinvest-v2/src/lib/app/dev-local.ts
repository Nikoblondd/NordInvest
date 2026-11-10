/*
 * Local click-through mode for development only: `NI_DEV_LOCAL=1 next dev`.
 * A fixed test member is signed in and every app document is kept in files in
 * the OS temp folder, so testing the app never reads or writes production data.
 * Never active in a production build.
 */
import { mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export const DEV_LOCAL = process.env.NODE_ENV === "development" && process.env.NI_DEV_LOCAL === "1";

export const DEV_USER = {
  id: "00000000-0000-4000-8000-00000000d001",
  email: "test@nordinvest.io",
  created_at: "2026-01-01T00:00:00Z",
  app_metadata: { nordinvest_role: "admin", nordinvest_access: "member" },
  user_metadata: { full_name: "Test Medlem", onboarded: true, tour: "done" },
};

const ROOT = join(tmpdir(), "ni-dev-store");
const file = (p: string) => join(ROOT, `${p}.json`);

export async function devRead<T>(p: string): Promise<T | null> {
  try { return JSON.parse(await readFile(file(p), "utf8")) as T; } catch { return null; }
}

export async function devWrite<T>(p: string, data: T): Promise<boolean> {
  try { await mkdir(dirname(file(p)), { recursive: true }); await writeFile(file(p), JSON.stringify(data)); return true; } catch { return false; }
}

export async function devList(prefix: string): Promise<string[]> {
  try { return (await readdir(join(ROOT, prefix))).map((f) => f.replace(/\.json$/, "")); } catch { return []; }
}
