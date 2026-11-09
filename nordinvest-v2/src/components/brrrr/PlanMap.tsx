"use client";

/*
 * What will be built near you: local plan proposals in hearing and plans
 * adopted in the last 24 months (Plandata), with homes and plots for sale on
 * top. Data loads for the area in view.
 */
import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Loader2, Search } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { btn, input } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import zipCentroids from "@/data/zip-centroids.json";

type Plan = { type: "Feature"; geometry: unknown; properties: { layer: "forslag" | "vedtaget"; plannavn?: string; plannr?: string; kommunenavn?: string; anvendelsegenerel?: string; datoforsl?: number; datovedt?: number; datostart?: number; datoslut?: number; doklink?: string; maxetager?: number; bygm2?: number; boligenhed?: number } };
type Listing = { lat: number; lon: number; plot: boolean; type: string; price: number | null; area: number | null; lot: number | null; address: string; url: string | null; image: string | null };

const C = zipCentroids as unknown as Record<string, [number, number]>;
const d8 = (n?: number) => (n ? `${String(n).slice(6, 8)}.${String(n).slice(4, 6)}.${String(n).slice(0, 4)}` : null);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const kr = (n: number | null) => (n == null ? "–" : `${Math.round(n).toLocaleString("da-DK")} kr`);

function inHearing(p: Plan["properties"]) {
  const t = Number(new Date().toISOString().slice(0, 10).replace(/-/g, ""));
  return p.layer === "forslag" && !!p.datostart && !!p.datoslut && t >= p.datostart && t <= p.datoslut;
}

export function PlanMap({ center }: { center: [number, number] | null }) {
  const box = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const map = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const layers = useRef<{ plans: any; homes: any } | null>(null);
  const [data, setData] = useState<{ plans: Plan[]; listings: Listing[]; tooBig?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState({ forslag: true, vedtaget: true, boliger: true, grunde: true });
  const [zip, setZip] = useState("");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let off = false;
    let t: ReturnType<typeof setTimeout> | null = null;
    (async () => {
      const L = (await import("leaflet")).default;
      if (off || !box.current || map.current) return;
      const m = L.map(box.current, { scrollWheelZoom: true }).setView(center ?? [56.1572, 10.2107], center ? 15 : 14);
      map.current = m;
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Plandata.dk · Boligsiden', maxZoom: 19 }).addTo(m);
      layers.current = { plans: L.layerGroup().addTo(m), homes: L.layerGroup().addTo(m) };
      if (center) L.circleMarker(center, { radius: 9, color: "#fff", weight: 3, fillColor: "#2563eb", fillOpacity: 1 }).addTo(m).bindTooltip("Jeres bolig");
      const load = async () => {
        const b = m.getBounds();
        setBusy(true); setErr(null);
        const r = await fetch(`/api/kort?bbox=${[b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map((n) => n.toFixed(5)).join(",")}`).catch(() => null);
        const j = await r?.json().catch(() => null);
        setBusy(false);
        if (!j?.ok) { setErr("Kortdata kunne ikke hentes."); return; }
        setData(j);
      };
      m.on("moveend", () => { if (t) clearTimeout(t); t = setTimeout(load, 450); });
      void load();
    })();
    return () => { off = true; if (t) clearTimeout(t); map.current?.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Draw whenever data or filters change.
  useEffect(() => {
    (async () => {
      if (!layers.current || !data) return;
      const L = (await import("leaflet")).default;
      const { plans, homes } = layers.current;
      plans.clearLayers(); homes.clearLayers();
      for (const f of data.plans) {
        const p = f.properties;
        if (!show[p.layer]) continue;
        const hearing = inHearing(p);
        const color = p.layer === "forslag" ? "#d97706" : "#2563eb";
        const html = `<div style="font-family:Inter,system-ui;font-size:13px;line-height:1.45;max-width:260px">
          <p style="margin:0;font-size:11px;font-weight:700;color:${color}">${p.layer === "forslag" ? (hearing ? "FORSLAG I HØRING" : "LOKALPLANFORSLAG") : "VEDTAGET LOKALPLAN"}</p>
          <p style="margin:2px 0 6px;font-weight:600;color:#0f172a">${esc(p.plannavn ?? "Lokalplan")}${p.plannr ? ` (nr. ${esc(String(p.plannr))})` : ""}</p>
          ${p.anvendelsegenerel ? `<p style="margin:0">Anvendelse: ${esc(p.anvendelsegenerel)}</p>` : ""}
          ${p.maxetager ? `<p style="margin:0">Op til ${p.maxetager} etager</p>` : ""}
          ${p.bygm2 ? `<p style="margin:0">Op til ${p.bygm2.toLocaleString("da-DK")} m² byggeri</p>` : ""}
          ${p.datostart && p.datoslut ? `<p style="margin:0">Høring: ${d8(p.datostart)}–${d8(p.datoslut)}</p>` : ""}
          ${p.datovedt ? `<p style="margin:0">Vedtaget: ${d8(p.datovedt)}</p>` : p.datoforsl ? `<p style="margin:0">Forslag: ${d8(p.datoforsl)}</p>` : ""}
          ${p.doklink ? `<a href="${esc(p.doklink)}" target="_blank" rel="noreferrer" style="display:inline-block;margin-top:6px;color:#1d4ed8;font-weight:600">Læs planen (PDF)</a>` : ""}</div>`;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        L.geoJSON(f as any, { style: { color, weight: hearing ? 3 : 2, fillColor: color, fillOpacity: 0.16, dashArray: p.layer === "forslag" ? "6 4" : undefined } }).bindPopup(html, { maxWidth: 280 }).addTo(plans);
      }
      for (const h of data.listings) {
        if (h.plot ? !show.grunde : !show.boliger) continue;
        const ppm = h.price && h.area ? Math.round(h.price / h.area) : null;
        const html = `<div style="font-family:Inter,system-ui;font-size:13px;line-height:1.45;width:220px">
          ${h.image ? `<img src="${esc(h.image)}" alt="" style="width:100%;height:110px;object-fit:cover;border-radius:8px;margin-bottom:6px"/>` : ""}
          <p style="margin:0;font-size:11px;font-weight:700;color:${h.plot ? "#047857" : "#0f172a"}">${h.plot ? "GRUND TIL SALG" : "TIL SALG"}</p>
          <p style="margin:2px 0;font-weight:600">${esc(h.address)}</p>
          <p style="margin:0">${kr(h.price)}${h.area ? ` · ${h.area} m²` : ""}${ppm ? ` · ${ppm.toLocaleString("da-DK")} kr/m²` : ""}${h.plot && h.lot ? ` · grund ${h.lot.toLocaleString("da-DK")} m²` : ""}</p>
          <p style="margin:6px 0 0;display:flex;gap:10px">${h.url ? `<a href="${esc(h.url)}" target="_blank" rel="noreferrer" style="color:#1d4ed8;font-weight:600">Annoncen</a>` : ""}${h.url && !h.plot ? `<a href="/app/projekter/ny?url=${encodeURIComponent(h.url)}" style="color:#1d4ed8;font-weight:600">Regn BRRRR</a>` : ""}</p></div>`;
        L.circleMarker([h.lat, h.lon], { radius: 6, color: "#fff", weight: 1.5, fillColor: h.plot ? "#059669" : "#0f172a", fillOpacity: 0.9 }).bindPopup(html).addTo(homes);
      }
    })();
  }, [data, show]);

  const list = useMemo(() => (data?.plans ?? []).filter((f) => show[f.properties.layer]).map((f) => f.properties)
    .sort((a, b) => (Number(inHearing(b)) - Number(inHearing(a))) || ((b.datovedt ?? b.datoforsl ?? 0) - (a.datovedt ?? a.datoforsl ?? 0))), [data, show]);

  const goZip = () => {
    const c = C[zip.trim()];
    if (!c) { setErr("Ukendt postnummer."); return; }
    map.current?.setView(c, 14);
  };

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader title="Kort over kommende byggeri" sub="Lokalplanforslag og lokalplaner vedtaget de sidste 24 måneder: det, der typisk bliver bygget inden for 1–2 år. Med boliger og grunde til salg ovenpå." />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <form onSubmit={(e) => { e.preventDefault(); goZip(); }} className="flex gap-2">
          <input value={zip} onChange={(e) => setZip(e.target.value)} placeholder="Postnummer" inputMode="numeric" className={clsx(input, "w-36")} aria-label="Postnummer" />
          <button type="submit" className={clsx(btn.secondary, "whitespace-nowrap")}><Search size={15} /> Gå til</button>
        </form>
        <div className="flex flex-wrap gap-1.5">
          {([["forslag", "Forslag", "bg-amber-500"], ["vedtaget", "Vedtaget", "bg-blue-600"], ["boliger", "Boliger", "bg-slate-900"], ["grunde", "Grunde", "bg-emerald-600"]] as const).map(([k, l, c]) => (
            <label key={k} className={clsx("flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-[13px] font-medium", show[k] ? "border-slate-300 bg-white text-slate-800" : "border-slate-200 text-slate-400")}>
              <input type="checkbox" className="sr-only" checked={show[k]} onChange={(e) => setShow((s) => ({ ...s, [k]: e.target.checked }))} />
              <span className={clsx("h-2.5 w-2.5 rounded-full", c, !show[k] && "opacity-30")} />{l}
            </label>
          ))}
        </div>
        {busy && <Loader2 size={16} className="animate-spin text-slate-400" />}
        {err && <span className="text-[13px] text-rose-700">{err}</span>}
      </div>

      <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="relative overflow-hidden rounded-2xl border border-slate-200 card-highlight">
          <div ref={box} className="h-[62vh] min-h-[380px] w-full" />
          {data?.tooBig && <p className="absolute left-1/2 top-4 z-[500] -translate-x-1/2 rounded-lg bg-slate-900 px-3 py-1.5 text-[13px] font-medium text-white">Zoom ind for at se planer og boliger</p>}
        </div>
        <aside className="min-w-0 rounded-2xl border border-slate-200 bg-white card-highlight">
          <p className="border-b border-slate-100 px-4 py-3 text-[15px] font-semibold text-slate-900">Planer i området <span className="font-normal text-slate-500">({list.length})</span></p>
          <ul className="max-h-[56vh] divide-y divide-slate-100 overflow-y-auto">
            {list.length === 0 && <li className="px-4 py-6 text-[14px] text-slate-500">{data ? "Ingen planer her. Flyt eller zoom kortet." : "Henter…"}</li>}
            {list.map((p, i) => (
              <li key={`${p.plannr}-${i}`} className="px-4 py-3">
                <p className={clsx("text-[11px] font-bold", p.layer === "forslag" ? "text-amber-700" : "text-blue-700")}>{p.layer === "forslag" ? (inHearing(p) ? "Forslag i høring" : "Forslag") : `Vedtaget ${d8(p.datovedt) ?? ""}`}</p>
                <p className="text-[14px] font-medium leading-snug text-slate-900">{p.plannavn}</p>
                <p className="text-[12px] text-slate-500">{[p.anvendelsegenerel, p.kommunenavn, p.datostart && p.datoslut ? `høring ${d8(p.datostart)}–${d8(p.datoslut)}` : null].filter(Boolean).join(" · ")}</p>
                {p.doklink && <a href={p.doklink} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[12px] font-semibold text-blue-700 hover:underline">Planen (PDF) <ExternalLink size={11} /></a>}
              </li>
            ))}
          </ul>
          <p className="border-t border-slate-100 px-4 py-3 text-[12px] text-slate-500">Kilder: Plandata.dk og Boligsiden. Byggesager (BBR) er ikke med endnu: de kræver adgang til Datafordelers sagsdata.</p>
        </aside>
      </div>
    </div>
  );
}
