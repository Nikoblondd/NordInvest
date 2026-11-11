"use client";

/*
 * What a lokalplan allows, read from the plan's own PDF: use, height, floors,
 * homes, building percentage, and the demands that cost money, each with its
 * paragraph and page. A plan is read once for everyone and then kept.
 */
import { useEffect, useRef, useState } from "react";
import { BookOpenText, ExternalLink, Loader2 } from "lucide-react";
import { btn } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import type { Kilde, LokalplanUdtraek } from "@/lib/lokalplan/extract";

type Res = { ok?: boolean; udtraek?: LokalplanUdtraek | null; kilde?: { doklink: string; sider: number; laest: string; model: string }; iGang?: boolean; error?: string };
const STEPS = ["Henter planens PDF", "Læser bestemmelserne", "Finder højde, etager og boliger", "Finder krav, der koster penge", "Tjekker paragraf og side"];
const KRAV: Record<string, string> = { grundejerforening: "Grundejerforening", tilslutningspligt: "Tilslutningspligt", parkeringsanlaeg: "Parkering", "vej-og-sti": "Vej og sti", stoejafskaermning: "Støj", regnvand: "Regnvand", faellesarealer: "Fællesarealer", beplantning: "Beplantning", materialer: "Materialer", "bevaring-og-nedrivning": "Bevaring", "almene-boliger": "Almene boliger", bopaelspligt: "Bopælspligt", udstykning: "Udstykning", udbygningsaftale: "Udbygningsaftale", ibrugtagning: "Ibrugtagning", andet: "Andet" };
const num = (n: number) => n.toLocaleString("da-DK", { maximumFractionDigits: 1 });
const day = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? new Date(s).toLocaleDateString("da-DK", { day: "numeric", month: "short", year: "numeric" }) : null);

function Ref({ k, href }: { k: Kilde; href?: string }) {
  // Some stored readings carry a broken "§" (a NUL followed by "a7") from the model's JSON.
  const par = k.paragraf?.replace(/\u0000a7/gi, "§").replace(/[\u0000-\u001f]/g, "").trim() || null;
  const t = [par ? (/^(§|forside|bilag|redeg)/i.test(par) ? par : `§ ${par}`) : null, k.side ? `s. ${k.side}` : null].filter(Boolean).join(" · ");
  if (!t) return null;
  const cls = "inline-flex shrink-0 items-center rounded bg-slate-100 px-1.5 py-px text-[11px] font-medium tabular-nums text-slate-500";
  return href && k.side ? <a href={`${href}#page=${k.side}`} target="_blank" rel="noreferrer" className={clsx(cls, "hover:bg-blue-50 hover:text-blue-700")}>{t}</a> : <span className={cls}>{t}</span>;
}

export function PlanReading({ planId, doklink }: { planId: string; doklink?: string }) {
  const [res, setRes] = useState<Res | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    setRes(null); setErr(null); setBusy(false);
    fetch(`/api/kort/lokalplan?planid=${planId}`).then((r) => r.json()).then((j: Res) => { if (alive.current) setRes(j); }).catch(() => { if (alive.current) setRes({ ok: true, udtraek: null }); });
    return () => { alive.current = false; };
  }, [planId]);
  useEffect(() => { if (!busy) return; const t = setInterval(() => setTick((x) => x + 1), 9000); return () => clearInterval(t); }, [busy]);

  const read = async () => {
    setBusy(true); setErr(null); setTick(0);
    for (let i = 0; i < 12 && alive.current; i++) {
      const r = await fetch("/api/kort/lokalplan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ planid: planId }) }).catch(() => null);
      const j = (await r?.json().catch(() => null)) as Res | null;
      if (!alive.current) return;
      if (j?.udtraek) { setRes(j); setBusy(false); return; }
      if (!j?.iGang) { setErr(j?.error ? "Planen kunne ikke læses. Prøv igen om lidt." : "Der kom ikke noget svar. Prøv igen om lidt."); setBusy(false); return; }
      await new Promise((ok) => setTimeout(ok, 15000));
    }
    if (alive.current) { setErr("Det tager længere end ventet. Prøv igen om et øjeblik."); setBusy(false); }
  };

  if (!res) return <div className="border-b border-slate-100 px-4 py-3"><div className="skeleton h-4 w-40" /></div>;
  const u = res.udtraek;
  if (!u) return (
    <div className="border-b border-slate-100 px-4 py-3">
      {busy ? (
        <div>
          <p className="flex items-center gap-2 text-[13px] font-semibold text-slate-900"><Loader2 size={14} className="animate-spin text-blue-600" /> {STEPS[Math.min(tick, STEPS.length - 1)]}…</p>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-600 transition-[width] duration-[9000ms] ease-linear" style={{ width: `${Math.min(95, 12 + tick * 14)}%` }} /></div>
          <p className="mt-1.5 text-[12px] text-slate-500">En plan er ofte 30–80 sider. Det tager 1–3 minutter, og kun første gang.</p>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 text-[13px] text-slate-600">Hvad må der bygges, hvor højt, og hvad koster kravene?</p>
          <button type="button" onClick={read} className={clsx(btn.primary, "min-h-[36px] shrink-0 px-3 text-[13px]")}><BookOpenText size={14} /> Læs planen</button>
        </div>
      )}
      {err && <p className="mt-2 text-[13px] text-rose-700">{err}</p>}
    </div>
  );

  const href = res.kilde?.doklink ?? doklink;
  const tiles: { l: string; v: string; k: Kilde }[] = [
    u.maxHoejdeM.vaerdi != null && { l: "Højde", v: `${num(u.maxHoejdeM.vaerdi)} m`, k: u.maxHoejdeM },
    u.maxEtager.vaerdi != null && { l: "Etager", v: num(u.maxEtager.vaerdi), k: u.maxEtager },
    u.antalBoliger.vaerdi != null && { l: "Boliger", v: num(u.antalBoliger.vaerdi), k: u.antalBoliger },
    u.bebyggelsesprocent.vaerdi != null && { l: "Bebyggelse", v: `${num(u.bebyggelsesprocent.vaerdi)} %`, k: u.bebyggelsesprocent },
    u.maxEtagearealM2.vaerdi != null && { l: "Etageareal", v: `${num(u.maxEtagearealM2.vaerdi)} m²`, k: u.maxEtagearealM2 },
  ].filter(Boolean) as { l: string; v: string; k: Kilde }[];
  const frist = day(u.status.hoeringsfrist.vaerdi);

  return (
    <div className="ni-rise border-b border-slate-100 px-4 py-3">
      <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">Planen tillader</p>
      {u.anvendelse.beskrivelse && <p className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[13px] leading-snug text-slate-800">{u.anvendelse.beskrivelse} <Ref k={u.anvendelse} href={href} /></p>}
      {tiles.length > 0 && (
        <dl className="mt-2.5 grid grid-cols-3 gap-px overflow-hidden rounded-lg bg-slate-900/5">
          {tiles.map((t) => (
            <div key={t.l} className="bg-white px-2.5 py-2">
              <dt className="text-[11px] text-slate-500">{t.l}</dt>
              <dd className="figure text-[17px] leading-tight text-slate-900">{t.v}</dd>
              <dd className="mt-0.5"><Ref k={t.k} href={href} /></dd>
            </div>
          ))}
        </dl>
      )}
      {frist && u.status.status === "forslag" && <p className="mt-2 text-[12px] font-semibold text-amber-800">Høringsfrist {frist}</p>}
      {u.delomraader.length > 1 && (
        <details className="group mt-2.5">
          <summary className="cursor-pointer list-none text-[12px] font-semibold text-slate-700 hover:text-slate-900 [&::-webkit-details-marker]:hidden">{u.delomraader.length} delområder og byggefelter <span className="text-slate-400 group-open:hidden">· vis</span></summary>
          <ul className="mt-1.5 space-y-1.5">
            {u.delomraader.map((x, i) => (
              <li key={i} className="text-[12px] leading-snug text-slate-600">
                <b className="font-semibold text-slate-900">{x.navn}</b>{x.anvendelse ? ` · ${x.anvendelse}` : ""}
                {[x.maxEtager != null && `${num(x.maxEtager)} etager`, x.maxHoejdeM != null && `${num(x.maxHoejdeM)} m`, x.bebyggelsesprocent != null && `${num(x.bebyggelsesprocent)} %`, x.maxEtagearealM2 != null && `${num(x.maxEtagearealM2)} m²`, x.antalBoliger != null && `${num(x.antalBoliger)} boliger`].filter(Boolean).map((t) => ` · ${t}`).join("")} <Ref k={x} href={href} />
              </li>
            ))}
          </ul>
        </details>
      )}
      {(u.krav.length > 0 || u.bevaring.findes || u.parkering.tekst) && (
        <details className="group mt-2.5" open={u.krav.length <= 4}>
          <summary className="cursor-pointer list-none text-[12px] font-semibold text-slate-700 hover:text-slate-900 [&::-webkit-details-marker]:hidden">Krav, der koster penge ({u.krav.length + (u.bevaring.findes ? 1 : 0) + (u.parkering.tekst ? 1 : 0)}) <span className="text-slate-400 group-open:hidden">· vis</span></summary>
          <ul className="mt-1.5 space-y-2">
            {u.parkering.tekst && <li className="text-[12px] leading-snug text-slate-600"><b className="font-semibold text-slate-900">Parkering</b> · {u.parkering.tekst} <Ref k={u.parkering} href={href} /></li>}
            {u.bevaring.findes && <li className="text-[12px] leading-snug text-slate-600"><b className="font-semibold text-slate-900">Bevaring</b> · {u.bevaring.beskrivelse} <Ref k={u.bevaring} href={href} /></li>}
            {u.krav.map((x, i) => <li key={i} className="text-[12px] leading-snug text-slate-600"><b className="font-semibold text-slate-900">{KRAV[x.type] ?? "Krav"}</b> · {x.tekst} <Ref k={x} href={href} /></li>)}
          </ul>
        </details>
      )}
      <p className="mt-2.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-400">
        Læst fra planens PDF{res.kilde ? ` (${res.kilde.sider} sider)` : ""}. Tjek altid paragraffen, før I handler på det.
        {href && <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-semibold text-blue-700 hover:underline">Åbn planen <ExternalLink size={10} /></a>}
      </p>
    </div>
  );
}
