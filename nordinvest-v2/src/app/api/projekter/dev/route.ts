import { NextRequest, NextResponse } from "next/server";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Project } from "@/lib/brrrr/project";

/* Development only: saves the preview project (/dev/projekt) to a temp file, with the same version lock as the real API. 404 in production. */
const file = join(tmpdir(), "ni-preview-8000.json");

export async function PUT(req: NextRequest) {
  if (process.env.NODE_ENV !== "development") return NextResponse.json({ ok: false }, { status: 404 });
  const body = (await req.json().catch(() => null)) as { project?: Project; baseVersion?: number } | null;
  if (!body?.project) return NextResponse.json({ ok: false }, { status: 400 });
  const cur = (await readFile(file, "utf8").then((s) => JSON.parse(s)).catch(() => null)) as Project | null;
  if (cur && cur.version !== body.baseVersion) return NextResponse.json({ ok: false, current: cur }, { status: 409 });
  const next: Project = { ...body.project, version: (cur?.version ?? 0) + 1, updatedAt: new Date().toISOString(), updatedBy: body.project.updatedBy };
  await writeFile(file, JSON.stringify(next));
  return NextResponse.json({ ok: true, project: next });
}
