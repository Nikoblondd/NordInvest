import { NextResponse, type NextRequest } from "next/server";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { viewer } from "@/lib/brrrr/viewer";
import { getProject } from "@/lib/brrrr/store";
import { ROOM_LABEL, type RoomKind } from "@/lib/brrrr/floorplan";
import { WORK_LABEL } from "@/lib/brrrr/renovation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const CLI = [process.env.HIGGSFIELD_BIN, join(homedir(), ".local/bin/higgsfield"), "/usr/local/bin/higgsfield", "/opt/homebrew/bin/higgsfield"].find((p) => p && existsSync(p));

/**
 * POST { roomId, roomName, kind, work, photo }: an illustration of the room
 * after renovation, made with the image model on this machine. It is an
 * illustration of the idea, never a picture of the actual home, and the page says so.
 */
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false }, { status: 403 });
  const p = await getProject(v, params.id);
  if (!p) return NextResponse.json({ ok: false }, { status: 404 });
  if (!CLI) return NextResponse.json({ ok: false, error: "Billedmodellen er ikke installeret på serveren." }, { status: 503 });
  const b = (await req.json().catch(() => ({}))) as { roomName?: string; kind?: RoomKind; work?: string[] };
  const kind = b.kind && ROOM_LABEL[b.kind] ? b.kind : "stue";
  const work = (b.work ?? []).map((k) => WORK_LABEL[k]).filter(Boolean).join(", ");
  const era = p.bbr?.yearBuilt ?? p.listing.yearBuilt;
  const prompt = `Interior photo, eye level, natural daylight, of a renovated ${{ koekken: "kitchen", alrum: "open kitchen and living room", bad: "bathroom", toilet: "small bathroom", stue: "living room", vaerelse: "bedroom" }[kind as string] ?? "room"} in a Danish ${p.listing.type === "lejlighed" ? "apartment" : "house"}${era ? ` built around ${era}` : ""}. Scandinavian, realistic, modest mid-range finish, no luxury, no people, no text.${work ? ` Shows: ${work}.` : ""}`;

  const url = await new Promise<string | null>((resolve) => {
    execFile(CLI, ["generate", "create", "gpt_image_2", "--prompt", prompt, "--aspect_ratio", "4:3", "--wait", "--wait-timeout", "4m"], { timeout: 280_000, env: { ...process.env, HOME: homedir() } }, (err, stdout, stderr) => {
      const m = `${stdout}\n${stderr}`.match(/https:\/\/\S+\.(?:png|jpe?g|webp)(?:\?\S*)?/i);
      resolve(m ? m[0] : null);
      void err;
    });
  });
  if (!url) return NextResponse.json({ ok: false, error: "Billedmodellen gav ikke et billede. Er Higgsfield logget ind på serveren?" }, { status: 502 });
  return NextResponse.json({ ok: true, url, prompt });
}
