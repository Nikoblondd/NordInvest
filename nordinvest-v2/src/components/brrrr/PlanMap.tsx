"use client";

/*
 * What will be built near you: local plan proposals in hearing and plans
 * adopted in the last 24 months (Plandata), with homes and plots for sale on
 * top. Vector map (MapLibre + OpenFreeMap, the same base as Boligkryds) that
 * follows the app's light or dark theme. Data loads for the area in view.
 */
import "maplibre-gl/dist/maplibre-gl.css";
import { PlanReading } from "./PlanReading";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Download, ExternalLink, Loader2, Search } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { btn, input } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import zipCentroids from "@/data/zip-centroids.json";

type PlanProps = { layer: "forslag" | "vedtaget"; planid?: number | string; plannavn?: string; plannr?: string; kommunenavn?: string; anvendelsegenerel?: string; datoforsl?: number; datovedt?: number; datostart?: number; datoslut?: number; doklink?: string; maxetager?: number; bygm2?: number; boligenhed?: number };
type Plan = { type: "Feature"; geometry: unknown; properties: PlanProps };
type Listing = { lat: number; lon: number; plot: boolean; type: string; price: number | null; area: number | null; lot: number | null; address: string; url: string | null; image: string | null };

type Parcel = { id: string; matrikelnr: string; ejerlavskode: string; kommunekode: string; bfe: string | null; area: number | null; share: number; status: "inde" | "delvist"; addresses: string[]; ownerType: string | null; ownerCode: string | null; geometry: { type: "MultiPolygon"; coordinates: number[][][][] } };
type ParcelInfo = { buildings: { use: string; year: number | null; area: number | null; homeArea: number | null }[]; valuation: { year: number; propertyValue: number | null; landValue: number | null } | null };
type Who = "alle" | "inde" | "privat" | "selskab" | "offentlig";
const WHO: [Who, string][] = [["alle", "Alle"], ["inde", "Helt inde"], ["privat", "Privat"], ["selskab", "Selskab"], ["offentlig", "Offentlig"]];
const PUBLIC = new Set(["20", "50", "60", "70", "80"]);
const whoOk = (p: Parcel, w: Who) => w === "alle" || (w === "inde" ? p.status === "inde" : w === "privat" ? p.ownerCode === "10" : w === "selskab" ? p.ownerCode === "30" : PUBLIC.has(p.ownerCode ?? ""));
const PARCEL = { inde: "#1d4ed8", delvist: "#d97706" };

/** Boligsiden's address page (sales history), from "Vej 1, 8000 By". */
function bsUrl(a: string) {
  const m = a.match(/^(.*),\s*(\d{4})\s+(.*)$/);
  if (!m) return null;
  const slug = (x: string) => x.toLowerCase().replace(/å/g, "aa").replace(/ø/g, "oe").replace(/æ/g, "ae").replace(/[.,]/g, "").replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
  return `https://www.boligsiden.dk/adresse/${slug(m[1])}-${m[2]}-${slug(m[3])}`;
}

function bounds(coords: unknown): [[number, number], [number, number]] | null {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  const walk = (c: unknown) => { if (Array.isArray(c) && typeof c[0] === "number") { w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1] as number); n = Math.max(n, c[1] as number); } else if (Array.isArray(c)) c.forEach(walk); };
  walk(coords);
  return Number.isFinite(w) ? [[w, s], [e, n]] : null;
}

function csv(plan: PlanProps, ps: Parcel[]) {
  const q = (x: unknown) => `"${String(x ?? "").replace(/"/g, '""')}"`;
  const rows = [["Matrikelnr", "Ejerlavskode", "BFE", "Adresser", "Ejertype", "Andel i planen", "Status", "Areal m2"], ...ps.map((p) => [p.matrikelnr, p.ejerlavskode, p.bfe, p.addresses.join(" / "), p.ownerType, `${Math.round(p.share * 100)} %`, p.status, p.area])];
  const blob = new Blob(["\ufeff" + rows.map((r) => r.map(q).join(";")).join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `matrikler-${(plan.plannavn ?? "plan").toLowerCase().replace(/[^a-z0-9æøå]+/g, "-").slice(0, 40)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

const C = zipCentroids as unknown as Record<string, [number, number]>;
const STYLE = { light: "https://tiles.openfreemap.org/styles/liberty", dark: "https://tiles.openfreemap.org/styles/dark" };
const COLOR = { forslag: "#d97706", vedtaget: "#2F5D50", bolig: "#171716", grund: "#059669" };
const d8 = (n?: number) => (n ? `${String(n).slice(6, 8)}.${String(n).slice(4, 6)}.${String(n).slice(0, 4)}` : null);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const kr = (n: number | null) => (n == null ? "–" : `${Math.round(n).toLocaleString("da-DK")} kr`);

function inHearing(p: PlanProps) {
  const t = Number(new Date().toISOString().slice(0, 10).replace(/-/g, ""));
  return p.layer === "forslag" && !!p.datostart && !!p.datoslut && t >= p.datostart && t <= p.datoslut;
}

/** Dark when the app is dark: forced by the member, or by the system under "System". */
const isDark = (el: Element | null) => !!el && getComputedStyle(el).colorScheme.includes("dark");

function planHtml(p: PlanProps) {
  return `<p class="pm-kicker" style="color:${p.layer === "forslag" ? COLOR.forslag : "rgb(var(--blue-600))"}">${p.layer === "forslag" ? (inHearing(p) ? "Forslag i høring" : "Lokalplanforslag") : "Vedtaget lokalplan"}</p>
    <p class="pm-title">${esc(p.plannavn ?? "Lokalplan")}${p.plannr ? ` (nr. ${esc(String(p.plannr))})` : ""}</p>
    ${p.anvendelsegenerel ? `<p>Anvendelse: ${esc(p.anvendelsegenerel)}</p>` : ""}
    ${p.maxetager ? `<p>Op til ${p.maxetager} etager</p>` : ""}
    ${p.bygm2 ? `<p>Op til ${p.bygm2.toLocaleString("da-DK")} m² byggeri</p>` : ""}
    ${p.datostart && p.datoslut ? `<p>Høring: ${d8(p.datostart)}–${d8(p.datoslut)}</p>` : ""}
    ${p.datovedt ? `<p>Vedtaget: ${d8(p.datovedt)}</p>` : p.datoforsl ? `<p>Forslag: ${d8(p.datoforsl)}</p>` : ""}
    ${p.doklink ? `<a href="${esc(p.doklink)}" target="_blank" rel="noreferrer">Læs planen (PDF)</a>` : ""}`;
}

function homeHtml(h: Listing) {
  const ppm = h.price && h.area ? Math.round(h.price / h.area) : null;
  return `${h.image ? `<img src="${esc(h.image)}" alt="" />` : ""}
    <p class="pm-kicker" style="color:${h.plot ? COLOR.grund : "rgb(var(--slate-500))"}">${h.plot ? "Grund til salg" : "Til salg"}</p>
    <p class="pm-title">${esc(h.address)}</p>
    <p>${kr(h.price)}${h.area ? ` · ${h.area} m²` : ""}${ppm ? ` · ${ppm.toLocaleString("da-DK")} kr/m²` : ""}${h.plot && h.lot ? ` · grund ${h.lot.toLocaleString("da-DK")} m²` : ""}</p>
    <p class="pm-links">${h.url ? `<a href="${esc(h.url)}" target="_blank" rel="noreferrer">Annoncen</a>` : ""}${h.url && !h.plot ? `<a href="/app/projekter/ny?url=${encodeURIComponent(h.url)}">Regn BRRRR</a>` : ""}</p>`;
}

const fc = (features: unknown[]) => ({ type: "FeatureCollection", features });

export function PlanMap({ center }: { center: [number, number] | null }) {
  const box = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const map = useRef<any>(null);
  const ready = useRef(false);
  const [data, setData] = useState<{ plans: Plan[]; listings: Listing[]; tooBig?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState({ forslag: true, vedtaget: true, boliger: true, grunde: true });
  const [zip, setZip] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<Plan | null>(null);
  const [parcels, setParcels] = useState<Parcel[] | null>(null);
  const [pBusy, setPBusy] = useState(false);
  const [pErr, setPErr] = useState<string | null>(null);
  const [who, setWho] = useState<Who>("alle");
  const [open, setOpen] = useState<string | null>(null);
  const [info, setInfo] = useState<Record<string, ParcelInfo | "fejl" | undefined>>({});
  const latest = useRef({ data, show, parcels, open, who });
  latest.current = { data, show, parcels, open, who };
  const selectRef = useRef<(p: Plan) => void>(() => {});

  // Push the current data into the map's sources (also after a style swap).
  const draw = () => {
    const m = map.current;
    if (!m || !ready.current) return;
    const { data: d, show: s } = latest.current;
    const plans = (d?.plans ?? []).filter((f) => s[f.properties.layer]).map((f, i) => ({ ...f, id: i, properties: { ...f.properties, hearing: inHearing(f.properties), i } }));
    const homes = (d?.listings ?? []).filter((h) => (h.plot ? s.grunde : s.boliger)).map((h, i) => ({ type: "Feature", id: i, geometry: { type: "Point", coordinates: [h.lon, h.lat] }, properties: { plot: h.plot, i: d!.listings.indexOf(h) } }));
    m.getSource("plans")?.setData(fc(plans));
    m.getSource("homes")?.setData(fc(homes));
    const ps = (latest.current.parcels ?? []).filter((p) => whoOk(p, latest.current.who));
    m.getSource("parcels")?.setData(fc(ps.map((p, i) => ({ type: "Feature", id: i, geometry: p.geometry, properties: { id: p.id, status: p.status, nr: p.matrikelnr, open: p.id === latest.current.open } }))));
  };

  useEffect(() => {
    let off = false;
    let t: ReturnType<typeof setTimeout> | null = null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let ml: any = null;

    const addLayers = () => {
      const m = map.current;
      // A calm base: no shop and café icons, no 3D buildings.
      for (const l of m.getStyle().layers ?? []) {
        if (/^poi/.test(l.id) || l.id.includes("poi_")) m.setLayoutProperty(l.id, "visibility", "none");
        if (l.type === "fill-extrusion") m.setLayoutProperty(l.id, "visibility", "none");
      }
      const dark = isDark(box.current);
      const adopted = dark ? "#80BCA8" : COLOR.vedtaget;
      m.addSource("plans", { type: "geojson", data: fc([]) });
      m.addLayer({ id: "plans-fill", type: "fill", source: "plans", paint: { "fill-color": ["match", ["get", "layer"], "forslag", COLOR.forslag, adopted], "fill-opacity": dark ? 0.2 : 0.14 } });
      m.addLayer({ id: "plans-line", type: "line", source: "plans", paint: { "line-color": ["match", ["get", "layer"], "forslag", COLOR.forslag, adopted], "line-width": ["case", ["get", "hearing"], 2.6, 1.6], "line-dasharray": ["match", ["get", "layer"], "forslag", ["literal", [2, 1.5]], ["literal", [1, 0]]] } });
      m.addSource("parcels", { type: "geojson", data: fc([]) });
      m.addLayer({ id: "parcels-fill", type: "fill", source: "parcels", paint: { "fill-color": ["match", ["get", "status"], "inde", PARCEL.inde, PARCEL.delvist], "fill-opacity": ["case", ["get", "open"], 0.45, dark ? 0.22 : 0.16] } });
      m.addLayer({ id: "parcels-line", type: "line", source: "parcels", paint: { "line-color": ["match", ["get", "status"], "inde", dark ? "#93b4ff" : PARCEL.inde, PARCEL.delvist], "line-width": ["case", ["get", "open"], 2.5, ["interpolate", ["linear"], ["zoom"], 13, 0.5, 17, 1.4]] } });
      m.addLayer({ id: "parcels-label", type: "symbol", source: "parcels", minzoom: 16, layout: { "text-field": ["get", "nr"], "text-size": 11, "text-font": ["Noto Sans Regular"] }, paint: { "text-color": dark ? "#e5e7eb" : "#1f2937", "text-halo-color": dark ? "#111" : "#fff", "text-halo-width": 1.2 } });
      m.addSource("homes", { type: "geojson", data: fc([]) });
      m.addLayer({
        id: "homes", type: "circle", source: "homes",
        paint: {
          "circle-color": ["case", ["get", "plot"], COLOR.grund, dark ? "#f0f0ec" : COLOR.bolig],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 3.5, 14, 6, 17, 9],
          "circle-stroke-color": dark ? "#171716" : "#ffffff",
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 10, 1, 15, 2],
          "circle-opacity": 0.95,
        },
      });
      if (center) {
        m.addSource("home", { type: "geojson", data: fc([{ type: "Feature", geometry: { type: "Point", coordinates: [center[1], center[0]] }, properties: {} }]) });
        m.addLayer({ id: "home-halo", type: "circle", source: "home", paint: { "circle-radius": 18, "circle-color": "#2F5D50", "circle-opacity": 0.18 } });
        m.addLayer({ id: "home-dot", type: "circle", source: "home", paint: { "circle-radius": 8, "circle-color": "#2F5D50", "circle-stroke-color": "#ffffff", "circle-stroke-width": 3 } });
      }
      ready.current = true;
      draw();
    };

    const load = async () => {
      const m = map.current;
      if (!m) return;
      const b = m.getBounds();
      setBusy(true); setErr(null);
      const r = await fetch(`/api/kort?bbox=${[b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map((n: number) => n.toFixed(5)).join(",")}`).catch(() => null);
      const j = await r?.json().catch(() => null);
      if (off) return;
      setBusy(false);
      if (!j?.ok) { setErr("Kortdata kunne ikke hentes. Prøv at flytte kortet."); return; }
      setData(j);
    };

    (async () => {
      const mod = await import("maplibre-gl");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ml = (mod as any).default ?? mod;
      if (off || !box.current || map.current) return;
      const m = new ml.Map({
        container: box.current, style: isDark(box.current) ? STYLE.dark : STYLE.light,
        center: center ? [center[1], center[0]] : [10.2107, 56.1572], zoom: center ? 15 : 13.5,
        minZoom: 6, maxZoom: 18.5, maxBounds: [[3, 53.5], [17.5, 58.2]], dragRotate: false, pitchWithRotate: false,
        attributionControl: { compact: true, customAttribution: "Plandata.dk · Matriklen · Boligsiden" }, fadeDuration: 0,
        pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      });
      m.touchZoomRotate.disableRotation();
      m.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
      map.current = m;
      m.on("style.load", addLayers);

      const popup = new ml.Popup({ offset: 10, maxWidth: "280px", className: "pm-popup" });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      m.on("click", (e: any) => {
        const pad = 8;
        const home = m.queryRenderedFeatures([[e.point.x - pad, e.point.y - pad], [e.point.x + pad, e.point.y + pad]], { layers: ["homes"] })[0];
        const d = latest.current.data;
        if (home && d) {
          const h = d.listings[home.properties.i];
          if (h) { popup.setLngLat([h.lon, h.lat]).setHTML(homeHtml(h)).addTo(m); return; }
        }
        const parcel = m.queryRenderedFeatures(e.point, { layers: ["parcels-fill"] })[0];
        if (parcel) { popup.remove(); setOpen(parcel.properties.id); document.getElementById(`pc-${parcel.properties.id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }); return; }
        const plan = m.queryRenderedFeatures(e.point, { layers: ["plans-fill"] })[0];
        if (plan && d) {
          const f = d.plans.filter((x) => latest.current.show[x.properties.layer])[plan.properties.i];
          if (f) { popup.setLngLat(e.lngLat).setHTML(planHtml(f.properties)).addTo(m); selectRef.current(f); }
        }
      });
      for (const id of ["homes", "plans-fill", "parcels-fill"]) {
        m.on("mouseenter", id, () => { m.getCanvas().style.cursor = "pointer"; });
        m.on("mouseleave", id, () => { m.getCanvas().style.cursor = ""; });
      }
      m.on("moveend", () => { if (t) clearTimeout(t); t = setTimeout(load, 400); });
      m.once("load", () => { box.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"); void load(); });
    })();

    // Follow the app theme: swap the base style and redraw our layers on top.
    const onTheme = () => {
      const m = map.current;
      if (!m) return;
      requestAnimationFrame(() => { ready.current = false; m.setStyle(isDark(box.current) ? STYLE.dark : STYLE.light); });
    };
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    window.addEventListener("ni-theme", onTheme);
    mq.addEventListener("change", onTheme);
    return () => {
      off = true; if (t) clearTimeout(t);
      window.removeEventListener("ni-theme", onTheme); mq.removeEventListener("change", onTheme);
      map.current?.remove(); map.current = null; ready.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(draw, [data, show, parcels, open, who]);

  // Choose a plan: zoom to it and load the parcels inside it.
  const select = async (f: Plan) => {
    setSel(f); setParcels(null); setPErr(null); setOpen(null); setWho("alle");
    const b = bounds((f.geometry as { coordinates?: unknown })?.coordinates);
    if (b) map.current?.fitBounds(b, { padding: 48, maxZoom: 17.5, duration: 800 });
    setPBusy(true);
    const r = await fetch("/api/kort/matrikler", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ geometry: f.geometry }) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setPBusy(false);
    if (!j?.ok) { setPErr(j?.error ?? "Matriklerne kunne ikke hentes. Prøv igen."); return; }
    setParcels(j.parcels);
  };
  selectRef.current = select;

  const close = () => { setSel(null); setParcels(null); setOpen(null); setPErr(null); };

  // Details for the open parcel, once.
  useEffect(() => {
    const p = parcels?.find((x) => x.id === open);
    if (!p || info[p.id]) return;
    fetch(`/api/kort/grund?id=${p.id}${p.bfe ? `&bfe=${p.bfe}` : ""}`).then((r) => r.json()).then((j) => setInfo((s) => ({ ...s, [p.id]: j?.ok ? j : "fejl" }))).catch(() => setInfo((s) => ({ ...s, [p.id]: "fejl" })));
  }, [open, parcels, info]);

  const shown = useMemo(() => (parcels ?? []).filter((p) => whoOk(p, who)), [parcels, who]);

  const list = useMemo(() => (data?.plans ?? []).filter((f) => show[f.properties.layer]).map((f) => f.properties)
    .sort((a, b) => (Number(inHearing(b)) - Number(inHearing(a))) || ((b.datovedt ?? b.datoforsl ?? 0) - (a.datovedt ?? a.datoforsl ?? 0))), [data, show]);

  const goZip = () => {
    const c = C[zip.trim()];
    if (!c) { setErr("Ukendt postnummer."); return; }
    map.current?.flyTo({ center: [c[1], c[0]], zoom: 12.5, duration: 900 });
  };

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader title="Kort over kommende byggeri" sub="Lokalplanforslag (før vedtagelse) og planer vedtaget de sidste 24 måneder. Vælg en plan for at se præcis hvilke matrikler, den dækker, og hvem der ejer dem." />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <form onSubmit={(e) => { e.preventDefault(); goZip(); }} className="flex gap-2">
          <input value={zip} onChange={(e) => setZip(e.target.value)} placeholder="Postnummer" inputMode="numeric" maxLength={4} className={clsx(input, "w-36")} aria-label="Postnummer" />
          <button type="submit" className={clsx(btn.secondary, "whitespace-nowrap")}><Search size={15} /> Gå til</button>
        </form>
        <div className="flex flex-wrap gap-1.5">
          {([["forslag", "Forslag", COLOR.forslag], ["vedtaget", "Vedtaget", "rgb(var(--blue-600))"], ["boliger", "Boliger", "rgb(var(--slate-900))"], ["grunde", "Grunde", COLOR.grund]] as const).map(([k, l, c]) => (
            <label key={k} className={clsx("flex h-9 cursor-pointer select-none items-center gap-2 rounded-lg border px-3 text-[13px] font-medium transition-colors active:scale-[0.98] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-blue-200", show[k] ? "border-slate-300 bg-white text-slate-800" : "border-slate-200 text-slate-400")}>
              <input type="checkbox" className="sr-only" checked={show[k]} onChange={(e) => setShow((s) => ({ ...s, [k]: e.target.checked }))} />
              <span className="h-2.5 w-2.5 rounded-full transition-opacity" style={{ background: c, opacity: show[k] ? 1 : 0.3 }} />{l}
            </label>
          ))}
        </div>
        {busy && <Loader2 size={16} className="animate-spin text-slate-400" aria-label="Henter kortdata" />}
        {err && <span className="text-[13px] text-rose-700" role="status">{err}</span>}
      </div>

      <div className="mt-3 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
          <div ref={box} className="h-[62vh] min-h-[380px] w-full" />
          {data?.tooBig && <p className="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 rounded-lg bg-slate-900 px-3 py-1.5 text-[13px] font-medium text-white">Zoom ind for at se planer og boliger</p>}
        </div>
        {sel ? (
          <aside className="min-w-0 rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-4 py-3">
              <button type="button" onClick={close} className="inline-flex items-center gap-1 text-[12px] font-semibold text-slate-500 hover:text-slate-900"><ArrowLeft size={13} /> Alle planer</button>
              <p className={clsx("mt-1 text-[11px] font-bold", sel.properties.layer === "forslag" ? "text-amber-700" : "text-blue-700")}>{sel.properties.layer === "forslag" ? (inHearing(sel.properties) ? "Forslag i høring" : "Forslag, ikke vedtaget") : `Vedtaget ${d8(sel.properties.datovedt) ?? ""}`}</p>
              <p className="text-[15px] font-semibold leading-snug text-slate-900">{sel.properties.plannavn}</p>
              <p className="text-[12px] text-slate-500">{[sel.properties.anvendelsegenerel, sel.properties.kommunenavn, sel.properties.plannr ? `nr. ${sel.properties.plannr}` : null].filter(Boolean).join(" · ")}</p>
              {parcels && (
                <>
                  <p className="mt-2 text-[13px] text-slate-700"><b className="tabular-nums">{parcels.filter((p) => p.status === "inde").length}</b> matrikler helt inde · <b className="tabular-nums">{parcels.filter((p) => p.status === "delvist").length}</b> delvist</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {WHO.map(([k, l]) => (
                      <button key={k} type="button" aria-pressed={who === k} onClick={() => setWho(k)} className={clsx("h-8 rounded-full px-2.5 text-[12px] font-semibold ring-1 transition-colors", who === k ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-600 ring-slate-200 hover:ring-slate-300")}>
                        {l} <span className="tabular-nums opacity-70">{parcels.filter((p) => whoOk(p, k)).length}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
            {sel.properties.planid != null && <PlanReading key={String(sel.properties.planid)} planId={String(sel.properties.planid)} doklink={sel.properties.doklink} />}
            <ul className="max-h-[calc(62vh-150px)] min-h-[200px] divide-y divide-slate-100 overflow-y-auto">
              {pBusy && [0, 1, 2, 3].map((i) => <li key={i} className="px-4 py-3"><div className="skeleton h-3 w-24" /><div className="skeleton mt-2 h-4 w-48" /><div className="skeleton mt-1.5 h-3 w-36" /></li>)}
              {pErr && <li className="px-4 py-6 text-[14px] text-rose-700">{pErr} <button type="button" className="font-semibold underline" onClick={() => void select(sel)}>Prøv igen</button></li>}
              {parcels && shown.length === 0 && <li className="px-4 py-6 text-[14px] text-slate-500">Ingen matrikler i dette filter.</li>}
              {shown.map((p) => {
                const isOpen = open === p.id;
                const inf = info[p.id];
                return (
                  <li key={p.id} id={`pc-${p.id}`} className={clsx(isOpen && "bg-slate-50")}>
                    <button type="button" onClick={() => {
                      setOpen(isOpen ? null : p.id);
                      const b = bounds(p.geometry.coordinates);
                      if (!isOpen && b) map.current?.fitBounds(b, { padding: 80, maxZoom: 18, duration: 600 });
                    }} className="block w-full px-4 py-3 text-left">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="text-[14px] font-semibold text-slate-900">Matr. {p.matrikelnr}</span>
                        <span className={clsx("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold", p.status === "inde" ? "bg-blue-50 text-blue-800" : "bg-amber-50 text-amber-800")}>{p.status === "inde" ? "Inde" : `${Math.round(p.share * 100)} % inde`}</span>
                      </span>
                      <span className="block text-[13px] text-slate-700">{p.addresses[0] ?? "Ingen adresse"}{p.addresses.length > 1 ? ` + ${p.addresses.length - 1}` : ""}</span>
                      <span className="block text-[12px] text-slate-500">{[p.ownerType ?? "Ejertype ukendt", p.area ? `${p.area.toLocaleString("da-DK")} m²` : null].filter(Boolean).join(" · ")}</span>
                    </button>
                    {isOpen && (
                      <div className="space-y-2 px-4 pb-4 text-[13px]">
                        <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
                          <dt className="text-slate-500">Ejerlavskode</dt><dd className="tabular-nums text-slate-900">{p.ejerlavskode}</dd>
                          <dt className="text-slate-500">BFE-nr.</dt><dd className="tabular-nums text-slate-900">{p.bfe ?? "–"}</dd>
                          <dt className="text-slate-500">Andel i planen</dt><dd className="tabular-nums text-slate-900">{Math.round(p.share * 100)} %</dd>
                          {inf && inf !== "fejl" && inf.valuation?.propertyValue ? <><dt className="text-slate-500">Ejendomsværdi {inf.valuation.year}</dt><dd className="tabular-nums text-slate-900">{kr(inf.valuation.propertyValue)}</dd></> : null}
                          {inf && inf !== "fejl" && inf.valuation?.landValue ? <><dt className="text-slate-500">Grundværdi {inf.valuation.year}</dt><dd className="tabular-nums text-slate-900">{kr(inf.valuation.landValue)}</dd></> : null}
                        </dl>
                        {!inf && <div className="skeleton h-3 w-40" />}
                        {inf && inf !== "fejl" && inf.buildings.length > 0 && <p className="text-slate-600">{inf.buildings.slice(0, 4).map((b) => `${b.use}${b.year ? ` (${b.year})` : ""}${b.area ? `, ${b.area} m²` : ""}`).join(" · ")}</p>}
                        {inf && inf !== "fejl" && inf.buildings.length === 0 && <p className="text-slate-600">Ubebygget grund.</p>}
                        {p.addresses.length > 1 && <p className="text-slate-600">{p.addresses.join(" · ")}</p>}
                        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[12px] text-slate-600">
                          <b className="text-slate-800">Ejer, ejet siden og købspris</b> kommer fra Ejerfortegnelsen (EJF) og vises her, når NordInvests adgang er godkendt. Indtil da: se handler på adressen hos Boligsiden.
                        </div>
                        <div className="flex flex-wrap gap-3">
                          {p.addresses[0] && bsUrl(p.addresses[0]) && <a href={bsUrl(p.addresses[0])!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline">Handler på Boligsiden <ExternalLink size={11} /></a>}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-4 py-3">
              <p className="text-[12px] text-slate-500">Matriklen og BBR (Datafordeler), Plandata.dk. Mange private ejere har reklamebeskyttelse: skriv personligt, ikke som masseudsendelse.</p>
              {parcels && parcels.length > 0 && <button type="button" onClick={() => csv(sel.properties, shown)} className={clsx(btn.secondary, "shrink-0")}><Download size={14} /> CSV</button>}
            </div>
          </aside>
        ) : (
        <aside className="min-w-0 rounded-xl border border-slate-200 bg-white">
            <p className="border-b border-slate-100 px-4 py-3 text-[15px] font-semibold text-slate-900">Planer i området <span className="font-normal text-slate-500">({list.length})</span></p>
            <ul className="max-h-[calc(62vh-104px)] min-h-[200px] divide-y divide-slate-100 overflow-y-auto">
              {list.length === 0 && (data ? <li className="px-4 py-6 text-[14px] text-slate-500">Ingen planer her. Flyt eller zoom kortet.</li>
                : [0, 1, 2, 3].map((i) => <li key={i} className="px-4 py-3"><div className="skeleton h-3 w-24" /><div className="skeleton mt-2 h-4 w-48" /><div className="skeleton mt-1.5 h-3 w-36" /></li>))}
              {list.map((p, i) => (
                <li key={`${p.plannr}-${i}`} className="cursor-pointer px-4 py-3 hover:bg-slate-50" onClick={() => { const f = data?.plans.find((x) => x.properties === p); if (f) void select(f); }}>
                  <p className={clsx("text-[11px] font-bold", p.layer === "forslag" ? "text-amber-700" : "text-blue-700")}>{p.layer === "forslag" ? (inHearing(p) ? "Forslag i høring" : "Forslag") : `Vedtaget ${d8(p.datovedt) ?? ""}`}</p>
                  <p className="text-[14px] font-medium leading-snug text-slate-900">{p.plannavn}</p>
                  <p className="text-[12px] text-slate-500">{[p.anvendelsegenerel, p.kommunenavn, p.datostart && p.datoslut ? `høring ${d8(p.datostart)}–${d8(p.datoslut)}` : null].filter(Boolean).join(" · ")}</p>
                  <span className="mt-1 mr-3 inline-flex text-[12px] font-semibold text-slate-900">Se matrikler →</span>
                  {p.doklink && <a href={p.doklink} onClick={(e) => e.stopPropagation()} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[12px] font-semibold text-blue-700 hover:underline">Planen (PDF) <ExternalLink size={11} /></a>}
                </li>
              ))}
            </ul>
            <p className="border-t border-slate-100 px-4 py-3 text-[12px] text-slate-500">Klik på en plan for at se matriklerne i den. Kilder: Plandata.dk, Matriklen, BBR og Boligsiden. Kortet: OpenFreeMap og OpenStreetMap.</p>
          </aside>
        )}
      </div>
    </div>
  );
}
