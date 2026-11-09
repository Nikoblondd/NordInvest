import { NextResponse } from "next/server";
import { appUser } from "@/lib/app/data";
import { hasToolAccess } from "@/lib/access";
import { generateLink, setAccess } from "@/lib/supabase/admin";
import { FIELD, INVITE_NEXT, linkUrl, newLink } from "@/lib/access/invite-link";
import { sendMail } from "@/lib/mail/send";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://nordinvest.io";
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/**
 * POST /api/app/partner { email, name }: a member invites their partner.
 * The partner gets full access and sees every shared project. The personal
 * link always comes back, so it can be sent by hand if the mail fails.
 */
export async function POST(req: Request) {
  const me = await appUser();
  if (!me || !hasToolAccess(me.user)) return NextResponse.json({ ok: false, error: "Log ind først." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { email?: string; name?: string };
  const email = String(b.email ?? "").trim().toLowerCase();
  const name = String(b.name ?? "").trim().slice(0, 120);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return NextResponse.json({ ok: false, error: "Skriv en gyldig e-mailadresse." }, { status: 422 });
  if (email === (me.user.email ?? "").toLowerCase()) return NextResponse.json({ ok: false, error: "Det er din egen e-mail." }, { status: 422 });

  const next = INVITE_NEXT.member;
  const link = await generateLink(email, `${SITE}${next}`, name || undefined);
  if ("error" in link) return NextResponse.json({ ok: false, error: "Kontoen kunne ikke oprettes. Prøv igen." }, { status: 502 });
  const { token, record } = newLink(next, "member");
  const ok = await setAccess(link.userId, "member", {
    nordinvest_invited_at: new Date().toISOString(), nordinvest_kind: "member", nordinvest_partner_of: me.user.id, [FIELD.invite]: record,
  });
  if (!ok) return NextResponse.json({ ok: false, error: "Adgangen kunne ikke gives. Prøv igen." }, { status: 502 });
  const url = linkUrl(SITE, link.userId, token);
  const from = me.name || me.user.email || "Din partner";
  const html = `<div style="font-family:Inter,Arial,sans-serif;font-size:15px;line-height:1.6;color:#0f172a;max-width:520px">
<p>Hej ${esc(name || "")}</p>
<p>${esc(from)} har inviteret dig til NordInvest, hvor I regner på boliger sammen: markedsværdi fra rigtige handler, plantegning, renovering og BRRRR-beregning.</p>
<p><a href="${url}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:8px">Opret din adgang</a></p>
<p style="color:#64748b;font-size:13px">Linket er personligt og virker én gang.</p></div>`;
  const res = await sendMail({ to: email, subject: `${from} har inviteret dig til NordInvest`, html, idempotencyKey: `partner-${link.userId}-${token.slice(0, 16)}` });
  return NextResponse.json({ ok: true, sent: res.ok, link: url, error: res.ok ? undefined : res.error ?? "Mailen kunne ikke sendes" });
}
