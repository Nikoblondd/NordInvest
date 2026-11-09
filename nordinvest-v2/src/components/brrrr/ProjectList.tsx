"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight, FolderOpen, Plus, Users } from "lucide-react";
import { Empty, Segmented, btn } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import type { ProjectSummary } from "@/lib/brrrr/project";

const kr = (n: number | null) => (n == null ? "Pris mangler" : `${Math.round(n).toLocaleString("da-DK")} kr`);
const when = (iso: string) => new Date(iso).toLocaleDateString("da-DK", { day: "numeric", month: "short" });

const VERDICT_TONE: Record<string, string> = {
  koeb: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  forhandl: "bg-amber-50 text-amber-900 ring-amber-200",
  drop: "bg-rose-50 text-rose-800 ring-rose-200",
};

export function ProjectList({ me, firstName, projects }: { me: string; firstName: string; projects: ProjectSummary[] }) {
  const [tab, setTab] = useState<"alle" | "mine" | "faelles">("alle");
  const list = useMemo(() => projects.filter((p) => (tab === "mine" ? p.owner === me && !p.shared : tab === "faelles" ? p.shared : true)), [projects, tab, me]);

  return (
    <div className="mx-auto max-w-[1080px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.028em] text-slate-900 sm:text-[30px]">Projekter</h1>
          <p className="mt-1 max-w-2xl text-[15px] text-slate-500">
            {firstName ? `${firstName}, et` : "Et"} projekt er én bolig: fra linket til konklusionen. Fælles projekter kan I begge se og rette.
          </p>
        </div>
        <Link href="/app/projekter/ny" className={clsx(btn.primary, "shadow-btn ring-1 ring-inset ring-white/10")}><Plus size={16} /> Nyt projekt</Link>
      </div>

      {projects.length > 0 && (
        <div className="mt-6">
          <Segmented label="Vis projekter" value={tab} onChange={setTab} options={[{ id: "alle", label: `Alle (${projects.length})` }, { id: "mine", label: "Kun mine" }, { id: "faelles", label: "Fælles" }]} size="sm" />
        </div>
      )}

      {list.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white">
          <Empty icon={<FolderOpen size={22} strokeWidth={1.8} />} title={projects.length ? "Ingen projekter her" : "Ingen projekter endnu"}
            text="Indsæt et link til en bolig fra Boligsiden eller mæglerens side. Værdi, BBR og handler i området hentes med det samme."
            action={<Link href="/app/projekter/ny" className={btn.primary}><Plus size={16} /> Nyt projekt</Link>} />
        </div>
      ) : (
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((p) => (
            <li key={p.id}>
              <Link href={`/app/projekter/${p.id}`} aria-label={`Åbn ${p.address}`}
                className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white card-highlight transition-transform hover:-translate-y-[1px] hover:shadow-card-lift">
                <div className="relative aspect-[16/9] bg-slate-100">
                  {p.image ? <img src={p.image} alt="" className="h-full w-full object-cover" loading="lazy" /> : null}
                  {p.shared && <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-md bg-white/95 px-2 py-0.5 text-[12px] font-semibold text-slate-700 ring-1 ring-slate-200"><Users size={12} strokeWidth={1.8} /> Fælles</span>}
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <p className="truncate text-[15px] font-semibold text-slate-900">{p.title}</p>
                  <p className="truncate text-[13px] text-slate-500">{p.address}</p>
                  <p className="mt-2 text-[15px] font-semibold tabular-nums text-slate-900">{kr(p.price)}</p>
                  <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                    {p.verdict ? (
                      <span className={clsx("truncate rounded-md px-2 py-0.5 text-[12px] font-semibold ring-1 ring-inset", VERDICT_TONE[p.verdict.split(":")[0]] ?? "bg-slate-50 text-slate-700 ring-slate-200")}>{p.verdict.split(":").slice(1).join(":") || p.verdict}</span>
                    ) : <span className="text-[12px] text-slate-400">Ikke regnet færdig</span>}
                    <span className="shrink-0 text-[12px] text-slate-400">{p.updatedBy.split(" ")[0]} · {when(p.updatedAt)}</span>
                  </div>
                </div>
                <span aria-hidden className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 text-[13px] font-semibold text-blue-700">Åbn projektet <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" /></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
