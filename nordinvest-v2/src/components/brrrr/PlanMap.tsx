"use client";

/*
 * What will be built near you: local plan proposals in hearing and plans
 * adopted in the last 24 months (Plandata), with homes and plots for sale on
 * top. Vector map (MapLibre + OpenFreeMap, the same base as Boligkryds) that
 * follows the app's light or dark theme. Data loads for the area in view.
 */
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Loader2, Search } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { btn, input } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import zipCentroids from "@/data/zip-centroids.json";

type PlanProps = { layer: "forslag" | "vedtaget"; plannavn?: string; plannr?: string; kommunenavn?: string; anvendelsegenerel?: string; datoforsl?: number; datovedt?: number; datostart?: number; datoslut?: number; doklink?: string; maxetager?: number; bygm2?: number; boligenhed?: number };
type Plan = { type: "Feature"; geometry: unknown; properties: PlanProps };
type Listing = { lat: number; lon: number; plot: boolean; type: string; price: number | null; area: number | null; lot: number | null; address: string; url: string | null; image: string | null };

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
  const latest = useRef({ data, show });
  latest.current = { data, show };

  // Push the current data into the map's sources (also after a style swap).
  const draw = () => {
    const m = map.current;
    if (!m || !ready.current) return;
    const { data: d, show: s } = latest.current;
    const plans = (d?.plans ?? []).filter((f) => s[f.properties.layer]).map((f, i) => ({ ...f, id: i, properties: { ...f.properties, hearing: inHearing(f.properties), i } }));
    const homes = (d?.listings ?? []).filter((h) => (h.plot ? s.grunde : s.boliger)).map((h, i) => ({ type: "Feature", id: i, geometry: { type: "Point", coordinates: [h.lon, h.lat] }, properties: { plot: h.plot, i: d!.listings.indexOf(h) } }));
    m.getSource("plans")?.setData(fc(plans));
    m.getSource("homes")?.setData(fc(homes));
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
        attributionControl: { compact: true, customAttribution: "Plandata.dk · Boligsiden" }, fadeDuration: 0,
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
        const plan = m.queryRenderedFeatures(e.point, { layers: ["plans-fill"] })[0];
        if (plan && d) {
          const p = d.plans.filter((f) => latest.current.show[f.properties.layer])[plan.properties.i]?.properties;
          if (p) popup.setLngLat(e.lngLat).setHTML(planHtml(p)).addTo(m);
        }
      });
      for (const id of ["homes", "plans-fill"]) {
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
  useEffect(draw, [data, show]);

  const list = useMemo(() => (data?.plans ?? []).filter((f) => show[f.properties.layer]).map((f) => f.properties)
    .sort((a, b) => (Number(inHearing(b)) - Number(inHearing(a))) || ((b.datovedt ?? b.datoforsl ?? 0) - (a.datovedt ?? a.datoforsl ?? 0))), [data, show]);

  const goZip = () => {
    const c = C[zip.trim()];
    if (!c) { setErr("Ukendt postnummer."); return; }
    map.current?.flyTo({ center: [c[1], c[0]], zoom: 14, duration: 900 });
  };

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader title="Kort over kommende byggeri" sub="Lokalplanforslag og lokalplaner vedtaget de sidste 24 måneder: det, der typisk bliver bygget inden for 1–2 år. Med boliger og grunde til salg ovenpå." />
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
        <aside className="min-w-0 rounded-xl border border-slate-200 bg-white">
          <p className="border-b border-slate-100 px-4 py-3 text-[15px] font-semibold text-slate-900">Planer i området <span className="font-normal text-slate-500">({list.length})</span></p>
          <ul className="max-h-[calc(62vh-104px)] min-h-[200px] divide-y divide-slate-100 overflow-y-auto">
            {list.length === 0 && (data ? <li className="px-4 py-6 text-[14px] text-slate-500">Ingen planer her. Flyt eller zoom kortet.</li>
              : [0, 1, 2, 3].map((i) => <li key={i} className="px-4 py-3"><div className="skeleton h-3 w-24" /><div className="skeleton mt-2 h-4 w-48" /><div className="skeleton mt-1.5 h-3 w-36" /></li>))}
            {list.map((p, i) => (
              <li key={`${p.plannr}-${i}`} className="px-4 py-3">
                <p className={clsx("text-[11px] font-bold", p.layer === "forslag" ? "text-amber-700" : "text-blue-700")}>{p.layer === "forslag" ? (inHearing(p) ? "Forslag i høring" : "Forslag") : `Vedtaget ${d8(p.datovedt) ?? ""}`}</p>
                <p className="text-[14px] font-medium leading-snug text-slate-900">{p.plannavn}</p>
                <p className="text-[12px] text-slate-500">{[p.anvendelsegenerel, p.kommunenavn, p.datostart && p.datoslut ? `høring ${d8(p.datostart)}–${d8(p.datoslut)}` : null].filter(Boolean).join(" · ")}</p>
                {p.doklink && <a href={p.doklink} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[12px] font-semibold text-blue-700 hover:underline">Planen (PDF) <ExternalLink size={11} /></a>}
              </li>
            ))}
          </ul>
          <p className="border-t border-slate-100 px-4 py-3 text-[12px] text-slate-500">Kilder: Plandata.dk og Boligsiden. Kortet: OpenFreeMap og OpenStreetMap. Byggesager (BBR) er ikke med endnu: de kræver adgang til Datafordelers sagsdata.</p>
        </aside>
      </div>
    </div>
  );
}
