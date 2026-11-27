"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Loader2 } from "lucide-react";
import Link from "next/link";
import { Toggle, btn, input } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";

const STEPS = ["Læser boligannoncen", "Finder boligen på Boligsiden og i BBR", "Henter handler i området", "Regner markedsværdien"];

export function NewProject({ initialUrl }: { initialUrl: string }) {
  const router = useRouter();
  const [url, setUrl] = useState(initialUrl);
  const [shared, setShared] = useState(true);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const running = useRef(false);

  const go = async (u = url) => {
    // One request at a time: a second click while the first runs does nothing (the server also never makes a copy).
    if (running.current) return;
    setError(null);
    if (!/^https?:\/\/\S+\.\S+/i.test(u.trim())) return setError("Indsæt et helt link til boligen, der starter med https://");
    running.current = true;
    setBusy(true); setStep(0);
    const t = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 4500);
    const r = await fetch("/api/projekter", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: u.trim(), shared }) }).catch(() => null);
    clearInterval(t);
    const j = (await r?.json().catch(() => null)) as { ok?: boolean; id?: string; error?: string } | null;
    if (j?.ok && j.id) return router.push(`/app/projekter/${j.id}`);
    running.current = false;
    setBusy(false);
    setError(j?.error ?? "Boligen kunne ikke hentes. Prøv igen, eller prøv linket fra Boligsiden.");
  };

  useEffect(() => {
    if (initialUrl && !started.current) { started.current = true; void go(initialUrl); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialUrl]);

  return (
    <div className="mx-auto max-w-[640px] px-4 py-6 sm:px-6 sm:py-10">
      <Link href="/app/projekter" className="inline-flex min-h-[40px] items-center gap-1.5 text-[14px] font-medium text-slate-500 hover:text-slate-900"><ArrowLeft size={16} /> Projekter</Link>
      <h1 className="mt-2 text-[26px] font-semibold tracking-[-0.028em] text-slate-900 sm:text-[30px]">Nyt projekt</h1>
      <p className="mt-1 text-[15px] text-slate-500">Indsæt linket til boligen. Vi henter prisen, billeder, plantegning, BBR og handler i området, og beregner en markedsværdi med et realistisk interval.</p>

      <form onSubmit={(e) => { e.preventDefault(); void go(); }} className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 card-highlight sm:p-5">
        <label htmlFor="url" className="text-[13px] font-medium text-slate-700">Link til boligen</label>
        <input id="url" value={url} onChange={(e) => setUrl(e.target.value)} disabled={busy} placeholder="https://www.boligsiden.dk/adresse/…" className={clsx(input, "mt-1.5")} autoComplete="off" />
        <div className="mt-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[14px] font-semibold text-slate-900">Fælles projekt</p>
            <p className="text-[13px] text-slate-500">Jeres partner kan se og rette det. Slå fra for et privat projekt.</p>
          </div>
          <Toggle on={shared} onChange={setShared} label="Fælles projekt" disabled={busy} />
        </div>
        {error && <p role="alert" className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-[14px] font-medium text-rose-700">{error}</p>}
        <button type="submit" disabled={busy} className={clsx(btn.primary, "mt-5 w-full shadow-btn ring-1 ring-inset ring-white/10")}>
          {busy ? <><Loader2 size={16} className="animate-spin" /> Henter boligen</> : error ? "Prøv igen" : "Opret projekt"}
        </button>
        {busy && (
          <ol className="mt-4 space-y-2" aria-live="polite">
            {STEPS.map((s, i) => (
              <li key={s} className={clsx("flex items-center gap-2 text-[14px]", i < step ? "text-slate-500" : i === step ? "font-medium text-slate-900" : "text-slate-400")}>
                {i < step ? <Check size={15} className="text-emerald-600" /> : i === step ? <Loader2 size={15} className="animate-spin text-blue-600" /> : <span className="h-[15px] w-[15px] rounded-full border border-slate-300" />}
                {s}
              </li>
            ))}
            <li className="pt-1 text-[13px] text-slate-400">Det tager typisk 15–40 sekunder.</li>
          </ol>
        )}
      </form>
    </div>
  );
}
