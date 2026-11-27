"use client";

/*
 * The homes found, on the map. Same light vector map as the rest of the app (MapLibre +
 * OpenFreeMap, follows the light or dark theme, no shop icons or 3D). Homes close together
 * are grouped in a circle with the count; a home is a dot in its score colour.
 */
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";

export type MapPoint = {
  id: string;
  lat: number;
  lon: number;
  price: number;
  cashFlow: number;
  score: number;
  capRate: number;
  image: string | null;
  title: string;
  city: string;
  href: string;
};

const STYLE = { light: "https://tiles.openfreemap.org/styles/liberty", dark: "https://tiles.openfreemap.org/styles/dark" };
/** Dark only when the app is dark: "Mørk" chosen, or "System" on a dark system. */
const isDark = (el: HTMLElement | null) => {
  const dark = !!el && (!!el.closest(".theme-dark") || (!!el.closest(".theme-auto") && window.matchMedia("(prefers-color-scheme: dark)").matches));
  if (el) el.dataset.theme = dark ? "dark" : "light";
  return dark;
};
const dk = (n: number) => (Number.isFinite(n) ? Math.round(n).toLocaleString("da-DK") : "–");
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const fc = (features: unknown[]) => ({ type: "FeatureCollection", features });
/** Dots for the homes with coordinates; `i` is the home's place in the full list (for the popup). */
const dots = (ps: MapPoint[]) => fc(ps.flatMap((p, i) => (Number.isFinite(p.lat) && Number.isFinite(p.lon) ? [{ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: { i, score: p.score } }] : [])));

function popupHtml(p: MapPoint) {
  const cf = p.cashFlow >= 0 ? "rgb(var(--emerald-600, 5 150 105))" : "rgb(var(--rose-600, 225 29 72))";
  return `${p.image ? `<img src="${esc(p.image)}" alt="" onerror="this.remove()" />` : ""}
    <p class="pm-kicker" style="color:rgb(var(--slate-500))">${esc(p.city || "Til salg")}</p>
    <p class="pm-title">${esc(p.title || "Ejendom")}</p>
    <p>${dk(p.price)} kr</p>
    <p class="pm-figs"><span>Cash flow<b style="color:${cf}">${dk(p.cashFlow)} kr/md.</b></span><span>Afkast<b>${p.capRate.toLocaleString("da-DK", { maximumFractionDigits: 1 })} %</b></span><span>Score<b>${p.score}</b></span></p>
    <p class="pm-links"><a href="${esc(p.href)}">Fuld analyse</a></p>`;
}

export default function DealMap({ points }: { points: MapPoint[] }) {
  const box = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const map = useRef<any>(null);
  const latest = useRef(points);
  latest.current = points;

  useEffect(() => {
    let off = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let ml: any = null;

    const data = () => dots(latest.current);

    const addLayers = () => {
      const m = map.current;
      for (const l of m.getStyle().layers ?? []) {
        if (/^poi/.test(l.id) || l.id.includes("poi_") || l.type === "fill-extrusion") m.setLayoutProperty(l.id, "visibility", "none");
      }
      const dark = isDark(box.current);
      m.addSource("deals", { type: "geojson", data: data(), cluster: true, clusterRadius: 44, clusterMaxZoom: 13 });
      m.addLayer({ id: "deal-groups", type: "circle", source: "deals", filter: ["has", "point_count"],
        paint: { "circle-color": dark ? "#e8ece9" : "#171716", "circle-opacity": 0.92, "circle-radius": ["step", ["get", "point_count"], 15, 10, 19, 100, 24], "circle-stroke-color": dark ? "#171716" : "#ffffff", "circle-stroke-width": 2 } });
      m.addLayer({ id: "deal-count", type: "symbol", source: "deals", filter: ["has", "point_count"],
        layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 12, "text-font": ["Noto Sans Bold"] }, paint: { "text-color": dark ? "#171716" : "#ffffff" } });
      m.addLayer({ id: "deal", type: "circle", source: "deals", filter: ["!", ["has", "point_count"]],
        paint: {
          "circle-color": ["step", ["get", "score"], "#e11d48", 45, "#f59e0b", 62, "#2F5D50", 78, "#059669"],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, 5, 14, 7.5, 17, 10],
          "circle-stroke-color": dark ? "#171716" : "#ffffff", "circle-stroke-width": 2,
        } });
      fit();
    };

    const fit = () => {
      const m = map.current;
      const ps = latest.current.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
      if (!m || !ps.length) return;
      if (ps.length === 1) { m.jumpTo({ center: [ps[0].lon, ps[0].lat], zoom: 14 }); return; }
      const w = Math.min(...ps.map((p) => p.lon)), e = Math.max(...ps.map((p) => p.lon)), s = Math.min(...ps.map((p) => p.lat)), n = Math.max(...ps.map((p) => p.lat));
      m.fitBounds([[w, s], [e, n]], { padding: 48, maxZoom: 14, duration: 0 });
    };

    (async () => {
      const mod = await import("maplibre-gl");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ml = (mod as any).default ?? mod;
      if (off || !box.current || map.current) return;
      const m = new ml.Map({
        container: box.current, style: isDark(box.current) ? STYLE.dark : STYLE.light,
        center: [10.6, 56.0], zoom: 6.4, minZoom: 5.5, maxZoom: 18, maxBounds: [[2, 53.2], [18.5, 58.6]],
        dragRotate: false, pitchWithRotate: false, fadeDuration: 0, attributionControl: { compact: true, customAttribution: "Boligsiden" },
        pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      });
      m.touchZoomRotate.disableRotation();
      m.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
      map.current = m;
      m.on("style.load", addLayers);
      const popup = new ml.Popup({ offset: 10, maxWidth: "280px", className: "pm-popup" });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      m.on("click", async (e: any) => {
        const pad = 8;
        const hit = m.queryRenderedFeatures([[e.point.x - pad, e.point.y - pad], [e.point.x + pad, e.point.y + pad]], { layers: ["deal-groups", "deal"] })[0];
        if (!hit) return;
        if (hit.properties.cluster) {
          const z = await m.getSource("deals").getClusterExpansionZoom(hit.properties.cluster_id).catch(() => m.getZoom() + 2);
          m.easeTo({ center: hit.geometry.coordinates, zoom: z, duration: 500 });
          return;
        }
        const p = latest.current[hit.properties.i];
        if (p) popup.setLngLat([p.lon, p.lat]).setHTML(popupHtml(p)).addTo(m);
      });
      for (const id of ["deal-groups", "deal"]) {
        m.on("mouseenter", id, () => { m.getCanvas().style.cursor = "pointer"; });
        m.on("mouseleave", id, () => { m.getCanvas().style.cursor = ""; });
      }
    })();

    const onTheme = () => requestAnimationFrame(() => map.current?.setStyle(isDark(box.current) ? STYLE.dark : STYLE.light));
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    window.addEventListener("ni-theme", onTheme);
    mq.addEventListener("change", onTheme);
    return () => {
      off = true;
      window.removeEventListener("ni-theme", onTheme); mq.removeEventListener("change", onTheme);
      map.current?.remove(); map.current = null;
    };
  }, []);

  // New results: new dots, and the view moves to them.
  useEffect(() => {
    const m = map.current;
    const src = m?.getSource?.("deals");
    if (!src) return;
    src.setData(dots(points));
    const ps = points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
    if (ps.length > 1) m.fitBounds([[Math.min(...ps.map((p) => p.lon)), Math.min(...ps.map((p) => p.lat))], [Math.max(...ps.map((p) => p.lon)), Math.max(...ps.map((p) => p.lat))]], { padding: 48, maxZoom: 14, duration: 400 });
  }, [points]);

  return <div ref={box} data-testid="deal-map" className="h-[min(72dvh,680px)] min-h-[420px] w-full overflow-hidden rounded-[26px] border border-slate-200 shadow-[0_18px_50px_-30px_rgba(15,19,17,0.35)]" />;
}
