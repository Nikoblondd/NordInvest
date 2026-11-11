"use client";

/*
 * Numbers that move. A figure tweens from its old value to the new one, and a
 * change shows a short +/− chip, so every edit visibly does something to the
 * money. Pure requestAnimationFrame: no library, and nothing moves for people
 * who ask for reduced motion.
 */
import { useEffect, useRef, useState } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { clsx } from "@/lib/clsx";

const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** The value, tweened over `ms` with an ease-out. */
export function useTween(value: number | null, ms = 650, fromZero = false): number | null {
  const [shown, setShown] = useState(fromZero && value != null && !reduced() ? 0 : value);
  const from = useRef<number | null>(fromZero && value != null ? 0 : value);
  useEffect(() => {
    if (value == null || from.current == null || reduced()) { from.current = value; setShown(value); return; }
    const a = from.current, b = value;
    if (a === b) return;
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      const v = a + (b - a) * e;
      from.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}

export const fmtKr = (n: number) => `${Math.round(n).toLocaleString("da-DK")} kr`;

/** A number that counts to its value. */
export function Ticker({ value, format = fmtKr, className, fallback = "–" }: { value: number | null; format?: (n: number) => string; className?: string; fallback?: string }) {
  const v = useTween(value);
  return <span className={className}>{v == null ? fallback : format(v)}</span>;
}

/** The last change of a value, shown for a moment. */
export function useDelta(value: number | null, min = 1): { delta: number; key: number } | null {
  const prev = useRef(value);
  const [d, setD] = useState<{ delta: number; key: number } | null>(null);
  useEffect(() => {
    const a = prev.current;
    prev.current = value;
    if (a == null || value == null || Math.abs(value - a) < min) return;
    setD({ delta: value - a, key: Date.now() });
    const t = setTimeout(() => setD(null), 2600);
    return () => clearTimeout(t);
  }, [value, min]);
  return d;
}

export function DeltaChip({ delta, className }: { delta: number; className?: string }) {
  const up = delta > 0;
  return (
    <span className={clsx("ni-pop inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold tabular-nums ring-1 ring-inset", up ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-rose-50 text-rose-800 ring-rose-200", className)}>
      {up ? <TrendingUp size={12} /> : <TrendingDown size={12} />}{up ? "+" : "−"}{Math.abs(Math.round(delta)).toLocaleString("da-DK")} kr
    </span>
  );
}

/**
 * The live value meter for the plan and the architect: what the home is worth
 * with the plan as drawn right now, against what it is worth as it stands.
 */
export function ValueMeter({ label, value, base, baseLabel, note }: { label: string; value: number | null; base: number | null; baseLabel: string; note?: string }) {
  const d = useDelta(value, 500);
  const diff = value != null && base != null ? value - base : null;
  const pct = value != null && base ? Math.max(-30, Math.min(30, ((value - base) / base) * 100)) : 0;
  return (
    <div aria-live="polite" className={clsx("rounded-2xl border bg-white px-4 py-3 shadow-card-lift transition-colors", d ? (d.delta > 0 ? "border-emerald-300" : "border-rose-300") : "border-slate-200")}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-[12px] font-medium text-slate-500">{label}</p>
        {d && <DeltaChip key={d.key} delta={d.delta} />}
      </div>
      <p className="figure mt-0.5 text-[24px] leading-tight text-slate-900"><Ticker value={value} fallback="Mangler" /></p>
      {diff != null && (
        <>
          <div className="relative mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <span className="absolute inset-y-0 left-1/2 w-px bg-slate-300" />
            <span className={clsx("absolute inset-y-0 rounded-full transition-all duration-700 ease-out", diff >= 0 ? "left-1/2 bg-emerald-500" : "right-1/2 bg-rose-500")} style={{ width: `${(Math.abs(pct) / 30) * 50}%` }} />
          </div>
          <p className="mt-1.5 text-[12px] text-slate-500">
            <span className={clsx("font-semibold tabular-nums", diff >= 0 ? "text-emerald-700" : "text-rose-700")}>{diff >= 0 ? "+" : "−"}<Ticker value={Math.abs(diff)} /></span> mod {baseLabel}{note ? ` · ${note}` : ""}
          </p>
        </>
      )}
    </div>
  );
}

/**
 * The one big number of a step: counts up when the step opens, and every change
 * pops a +/− chip next to it. `progress` (0–1) draws a bar under it.
 */
export function Hero({ label, value, format = fmtKr, signed = false, sub, tone = "plain", progress, fallback = "Mangler" }: {
  label: string; value: number | null; format?: (n: number) => string; signed?: boolean; sub?: React.ReactNode;
  tone?: "plain" | "pos" | "neg" | "auto"; progress?: number | null; fallback?: string;
}) {
  const v = useTween(value, 900, true);
  const d = useDelta(value, 500);
  const t = tone === "auto" ? (value == null ? "plain" : value >= 0 ? "pos" : "neg") : tone;
  const text = v == null ? fallback : `${signed && v > 0.5 ? "+" : signed && v < -0.5 ? "−" : ""}${format(signed ? Math.abs(v) : v)}`;
  return (
    <section aria-live="polite" className="ni-rise">
      <p className="flex items-center gap-2 text-[15px] text-slate-500">
        {t !== "plain" && v != null && <span aria-hidden className={clsx("h-2 w-2 rounded-full", t === "pos" ? "bg-emerald-600" : "bg-rose-600")} />}
        {label}
      </p>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className={clsx("figure text-[40px] leading-[1.02] tracking-[-0.03em] sm:text-[56px]", v == null ? "text-slate-400" : "text-slate-900")}>{text}</p>
        {d && <DeltaChip key={d.key} delta={d.delta} className="text-[13px]" />}
      </div>
      {progress != null && (
        <div className="mt-3 h-2 max-w-[520px] overflow-hidden rounded-full bg-slate-200/70">
          <span className="block h-full rounded-full bg-blue-600 transition-[width] duration-700 ease-out" style={{ width: `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%` }} />
        </div>
      )}
      {sub && <div className="mt-2 text-[15px] text-slate-500">{sub}</div>}
    </section>
  );
}
