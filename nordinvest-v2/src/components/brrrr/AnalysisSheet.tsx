"use client";

/*
 * Regneark: every analysis in one sortable table (saved projects and unsaved
 * drafts alike), with a download for Excel. The figures are the ones each
 * project saved last; nothing is recalculated here.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Download } from "lucide-react";
import { btn } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import type { ProjectSummary } from "@/lib/brrrr/project";

type Row = { p: ProjectSummary; price: number | null; value: number | null; reno: number | null; cash: number | null; cf: number | null; eq: number | null; verdict: string; margin: number | null };
type Key = "address" | "price" | "value" | "reno" | "cash" | "cf" | "eq" | "margin" | "updatedAt";
const COLS: { k: Key; l: string; hint?: string }[] = [
  { k: "address", l: "Bolig" }, { k: "price", l: "Pris" }, { k: "value", l: "Værdi efter" }, { k: "reno", l: "Renovering" },
  { k: "cash", l: "Egne penge", hint: "Det meste, I skal have i boligen på én gang" }, { k: "cf", l: "Cash flow/md." },
  { k: "eq", l: "Friværdi", hint: "Ny værdi minus alt, I lægger i" }, { k: "margin", l: "Margin", hint: "Friværdi i procent af pris og renovering" }, { k: "updatedAt", l: "Opdateret" },
];
const num = (n: number | null) => (n == null ? "–" : Math.round(n).toLocaleString("da-DK"));
const VERDICT: Record<string, string> = { koeb: "Køb", forhandl: "Forhandl", drop: "Lad være" };
const GOAL = 100;

export function AnalysisSheet({ projects, drafts }: { projects: ProjectSummary[]; drafts: ProjectSummary[] }) {
  const [sort, setSort] = useState<{ k: Key; dir: 1 | -1 }>({ k: "updatedAt", dir: -1 });
  const rows = useMemo<Row[]>(() => [...projects, ...drafts].map((p) => {
    const s = p.stats ?? null;
    const all = p.price != null && s ? p.price + (s.renovation ?? 0) : null;
    return { p, price: p.price, value: s?.value ?? null, reno: s?.renovation ?? null, cash: s?.peakCash ?? null, cf: s?.cashflow ?? null, eq: s?.equityCreated ?? null, verdict: VERDICT[p.verdict?.split(":")[0] ?? ""] ?? "", margin: all && s?.equityCreated != null ? (s.equityCreated / all) * 100 : null };
  }), [projects, drafts]);
  const sorted = useMemo(() => {
    const get = (r: Row): string | number | null => (sort.k === "address" ? r.p.address : sort.k === "updatedAt" ? r.p.updatedAt : r[sort.k]);
    return [...rows].sort((a, b) => {
      const x = get(a), y = get(b);
      if (x == null) return 1;
      if (y == null) return -1;
      return (typeof x === "string" ? x.localeCompare(String(y), "da") : x - (y as number)) * sort.dir;
    });
  }, [rows, sort]);

  const download = () => {
    const head = ["Bolig", "Pris", "Værdi efter", "Renovering", "Egne penge", "Cash flow pr. md.", "Friværdi", "Margin %", "Konklusion", "Gemt", "Opdateret", "Link"];
    const cell = (v: string | number | null) => (v == null ? "" : typeof v === "number" ? String(Math.round(v * 10) / 10).replace(".", ",") : `"${v.replace(/"/g, '""')}"`);
    const lines = sorted.map((r) => [r.p.address, r.price, r.value, r.reno, r.cash, r.cf, r.eq, r.margin, r.verdict, r.p.draft ? "Nej" : "Ja", r.p.updatedAt.slice(0, 10), `${location.origin}/app/projekter/${r.p.id}`].map(cell).join(";"));
    // Semicolons and a BOM: opens straight in a Danish Excel with æ, ø and å intact.
    const blob = new Blob(["﻿" + [head.join(";"), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `nordinvest-analyser-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const n = rows.length;
  return (
    <section className="mt-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[14px] text-slate-600"><b className="figure text-[20px] text-slate-900">{n}</b> af {GOAL} analyser. De første hundrede lærer jer mere end det første køb.</p>
          <div className="mt-2 h-1.5 w-56 max-w-full overflow-hidden rounded-full bg-slate-100" aria-hidden><span className="block h-full rounded-full bg-blue-600" style={{ width: `${Math.min(100, (n / GOAL) * 100)}%` }} /></div>
        </div>
        <button type="button" onClick={download} disabled={!n} className={btn.secondary}><Download size={15} /> Hent til Excel</button>
      </div>
      <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full min-w-[860px] border-collapse text-[14px]">
          <thead>
            <tr className="border-b border-slate-200 text-left text-[12px] text-slate-500">
              {COLS.map((c) => (
                <th key={c.k} scope="col" title={c.hint} aria-sort={sort.k === c.k ? (sort.dir === 1 ? "ascending" : "descending") : undefined} className={clsx("whitespace-nowrap px-3 py-2.5 font-medium first:pl-4 last:pr-4", c.k !== "address" && "text-right")}>
                  <button type="button" onClick={() => setSort((s) => ({ k: c.k, dir: s.k === c.k ? (s.dir === 1 ? -1 : 1) : c.k === "address" ? 1 : -1 }))} className={clsx("inline-flex items-center gap-1 hover:text-slate-900", sort.k === c.k && "text-slate-900")}>
                    {c.l}{sort.k === c.k && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.p.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                <td className="max-w-[260px] px-3 py-2.5 pl-4">
                  <Link href={`/app/projekter/${r.p.id}`} className="block truncate font-medium text-slate-900 hover:underline">{r.p.address || r.p.title}</Link>
                  <span className="text-[12px] text-slate-500">{r.verdict || "Ikke regnet færdig"}{r.p.draft ? " · kladde" : ""}</span>
                </td>
                <td className="px-3 py-2.5 text-right text-slate-700">{num(r.price)}</td>
                <td className="px-3 py-2.5 text-right text-slate-700">{num(r.value)}</td>
                <td className="px-3 py-2.5 text-right text-slate-700">{num(r.reno)}</td>
                <td className="px-3 py-2.5 text-right text-slate-700">{num(r.cash)}</td>
                <td className={clsx("px-3 py-2.5 text-right", r.cf != null && r.cf < 0 ? "text-rose-700" : "text-slate-700")}>{num(r.cf)}</td>
                <td className={clsx("px-3 py-2.5 text-right font-medium", r.eq != null && r.eq < 0 ? "text-rose-700" : "text-slate-900")}>{num(r.eq)}</td>
                <td className="px-3 py-2.5 text-right text-slate-700">{r.margin == null ? "–" : `${r.margin.toLocaleString("da-DK", { maximumFractionDigits: 0 })} %`}</td>
                <td className="whitespace-nowrap px-3 py-2.5 pr-4 text-right text-[13px] text-slate-500">{new Date(r.p.updatedAt).toLocaleDateString("da-DK", { day: "numeric", month: "short" })}</td>
              </tr>
            ))}
            {!n && <tr><td colSpan={COLS.length} className="px-4 py-8 text-center text-slate-500">Ingen analyser endnu. Indsæt et boliglink for at lave den første.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[12px] text-slate-400">Beløb i kr. Tallene er fra hver analyses seneste gemte beregning.</p>
    </section>
  );
}
