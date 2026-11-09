"use client";

import { useEffect } from "react";
import { captureEvent } from "@/lib/analytics-events";
import { ArrowRight } from "lucide-react";
import { clsx } from "@/lib/clsx";


/**
 * Shown after the free analyses on the public analyzer: NordInvest is private,
 * so the only way on is an access request.
 */
export function PaywallGate({
  score,
  rating,
  verdict,
  max,
  scoreColor,
  kind = "rental",
}: {
  score: number;
  rating: string;
  verdict: string;
  max: number;
  scoreColor: string;
  kind?: "rental" | "flip";
}) {
  useEffect(() => captureEvent("paywall_shown", { tier: "access" }), []);
  const pct = Math.max(0, Math.min(100, score));

  return (
    <section className="mx-auto max-w-[560px] px-1 sm:px-0" aria-labelledby="paywall-h">
      {/* The hook: the score they already earned, the rest blurred behind it. */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_30px_-16px_rgba(15,23,42,0.25)] sm:p-6">
        <div className="flex items-center gap-4">
          <div className="relative h-16 w-16 shrink-0" role="img" aria-label={`Score ${score} af 100: ${rating}`}>
            <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90" aria-hidden>
              <circle cx="32" cy="32" r="28" fill="none" stroke="#e2e8f0" strokeWidth="5" />
              <circle
                cx="32" cy="32" r="28" fill="none" strokeWidth="5" strokeLinecap="round"
                className={clsx("stroke-current", scoreColor)}
                strokeDasharray={`${(pct / 100) * 175.9} 175.9`}
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-[19px] font-semibold tabular-nums text-slate-900">{score}</span>
          </div>
          <div className="min-w-0">
            <p className="text-[15px] font-semibold text-slate-900">
              {score} / 100 · <span className={scoreColor}>{rating}</span>
            </p>
            <p className="mt-0.5 line-clamp-2 text-[14px] leading-snug text-slate-500">{verdict}</p>
          </div>
        </div>
        <div aria-hidden className="mt-4 space-y-2 blur-[5px] select-none">
          <div className="flex justify-between text-[14px] text-slate-500"><span>{kind === "flip" ? "Fortjeneste efter skat" : "Cash flow pr. md."}</span><span className="font-semibold text-emerald-600">{kind === "flip" ? "+ 1··.··· kr" : "+ 2.4·· kr"}</span></div>
          <div className="h-2.5 rounded-full bg-gradient-to-r from-blue-600 via-blue-300 to-emerald-500" />
          <div className="flex justify-between text-[14px] text-slate-500"><span>{kind === "flip" ? "Dit maksimale bud" : "Buffer før tab"}</span><span className="font-semibold text-slate-900">{kind === "flip" ? "·.···.··· kr" : "+1,· %-point"}</span></div>
        </div>
      </div>

      <h3 id="paywall-h" className="mt-9 text-[30px] font-semibold leading-[1.1] tracking-[-0.03em] text-slate-900 [text-wrap:balance] sm:text-[36px]">
        Resten kræver adgang.
      </h3>
      <p className="mt-3 text-[16px] leading-relaxed text-slate-600">NordInvest er et lukket værktøj. Send en anmodning, så vender vi tilbage.</p>
      <a href="/adgang" className="mt-6 inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-blue-600 px-6 text-[16px] font-semibold text-white hover:bg-blue-700">
        Anmod om adgang <ArrowRight size={17} />
      </a>
      <p className="mt-3 text-[13px] text-slate-500">Max {max} gratis analyser.</p>
    </section>
  );
}
