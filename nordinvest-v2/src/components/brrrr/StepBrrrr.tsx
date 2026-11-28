"use client";

import { CircleCheck, CircleSlash, Handshake, Plus, Trash2 } from "lucide-react";
import { Segmented, btn } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import type { Derived } from "@/lib/brrrr/model";
import type { Assumptions, Project } from "@/lib/brrrr/project";
import type { Line } from "@/lib/brrrr/finance";
import type { Update } from "./ProjectApp";
import { Missing, NumField, Panel, Source, Group } from "./parts";
import { kr, krMd, pct, signed } from "./fmt";
import { NumberInput } from "@/components/ui/NumberInput";
import { Negotiation } from "./Negotiation";
import { Pitfalls } from "./Pitfalls";
import { EquityHouse } from "./EquityHouse";
import { SALE_MONTHS } from "@/lib/brrrr/flip";
import type { PitfallStep } from "@/lib/brrrr/pitfalls";

const rk = (n: number) => Math.round(n / 1000) * 1000;

export function StepBrrrr({ p, d, update, go }: { p: Project; d: Derived; update: Update; go: (s: PitfallStep) => void }) {
  const a = p.assumptions;
  const set = <K extends keyof Assumptions>(k: K, v: Assumptions[K]) => update((x) => ({ ...x, assumptions: { ...x.assumptions, [k]: v } }));
  const r = d.result;
  const v = d.verdict;
  const f = d.flip;
  const path = d.path;
  const i = d.input;
  const own = !!(a.offerPrice && a.offerPrice > 0 && a.offerPrice !== p.listing.price);

  return (
    <div className="max-w-[880px] space-y-7">
      {/* Conclusion first: both ways of using the home, and one recommendation. */}
      {v && r && i && f && path ? (
        <section data-testid="conclusion" className="ni-pane rounded-[22px] p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className={clsx("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset", path.kind === "drop" ? "bg-rose-100 text-rose-700 ring-rose-200" : path.kind === "forhandl" ? "bg-amber-100 text-amber-700 ring-amber-200" : "bg-emerald-100 text-emerald-700 ring-emerald-200")}>
              {path.kind === "drop" ? <CircleSlash size={22} strokeWidth={1.8} /> : path.kind === "forhandl" ? <Handshake size={22} strokeWidth={1.8} /> : <CircleCheck size={22} strokeWidth={1.8} />}
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-slate-600">Konklusion</p>
              <h2 className="text-[24px] font-semibold leading-tight tracking-[-0.02em] text-slate-900 [text-wrap:balance]">{path.title}</h2>
              <p className="mt-1.5 max-w-[64ch] text-[15px] leading-relaxed text-slate-800">{own ? path.text.replace(/udbudsprisen/g, "jeres købspris") : path.text}</p>
              {own && <p className="mt-1.5 text-[13px] text-slate-500">Regnet med jeres købspris på {kr(i.price)}. Boligen er udbudt til {kr(p.listing.price)}.</p>}
            </div>
          </div>

          <div className="mt-5 grid items-start gap-3 md:grid-cols-2">
            <Way testid="way-rent" title="Behold og lej ud" sub="BRRRR: renovér, lej ud, omlæg lånet" ok={v.kind === "koeb"} mid={v.kind === "forhandl"}
              verdict={v.kind === "koeb" ? "Holder" : v.kind === "forhandl" ? `Holder ved ${kr(v.maxPrice ?? 0)}` : "Holder ikke"}
              reason={v.kind === "koeb" ? null : (own ? v.reasons[0]?.replace(/udbudsprisen/g, "jeres købspris") : v.reasons[0]) ?? null}
              figs={[
                { k: "Cash flow før afdrag", v: krMd(r.monthly.cashflowExPrincipal), tone: r.monthly.cashflowExPrincipal >= 0 ? "pos" : "neg" },
                { k: "Bundet egenkapital", v: kr(rk(r.cashLeft)) },
                { k: "Ved +2 %-point", v: krMd(r.stress.cashflow), tone: r.stress.cashflow >= -1000 ? undefined : "neg" },
                { k: "Afkast på egenkapital", v: r.cocPct == null ? "Uendeligt" : pct(r.cocPct) },
              ]}
              more={<p>Kravene: egenkapitalen rækker til det meste, I skal have i boligen på én gang ({kr(Math.max(r.peakCash, r.cashLeft))} mod {kr(a.equity)}), cash flow før afdrag mindst 0 kr, højst −1.000 kr/md. ved +2 procentpoint, og værdien efter mindst 10 % over alt, I lægger i (nu {signed(r.equityCreated)}).</p>} />
            <Way testid="way-flip" title="Sælg efter renovering" sub={`Flip: købt, renoveret og solgt på ca. ${f.months} måneder`} ok={f.kind === "god" && f.equityOk} mid={f.kind === "tynd"}
              verdict={f.kind === "god" ? (f.equityOk ? "Holder" : "Kræver mere egenkapital") : f.kind === "tynd" ? "Tynd gevinst" : "Holder ikke"}
              reason={f.kind === "god" && !f.equityOk ? `I skal have ${kr(rk(f.ownCash))} i boligen undervejs. I har ${kr(a.equity)}.` : f.kind === "tynd" ? "Der er gevinst, men under 10 % af alt, I lægger i, når salget er betalt." : f.kind === "drop" ? "Salget dækker ikke det, I har lagt i boligen." : null}
              figs={[
                { k: "Gevinst efter skat", v: kr(rk(f.profit)), tone: f.profit >= 0 ? "pos" : "neg" },
                { k: "Afkast på egne penge", v: f.returnPct == null ? "–" : pct(f.returnPct) },
                { k: "Salgspris", v: kr(rk(f.sale)) },
                { k: "Skat af gevinsten", v: kr(rk(f.tax)) },
              ]}
              more={(
                <ul className="divide-y divide-slate-100">
                  <FlipRow k="Salgspris (værdi efter renovering)" v={f.sale} />
                  <FlipRow k="Salgsomkostninger (mægler, rapporter, advokat)" v={-f.saleCosts} />
                  <FlipRow k="Købspris, omkostninger, renovering og renter" v={-(f.allIn - f.saleHolding)} />
                  <FlipRow k={`Renter og udgifter i ${SALE_MONTHS} mdr. til salg`} v={-f.saleHolding} />
                  <FlipRow k="Gevinst før skat" v={f.profitBeforeTax} strong />
                  <FlipRow k="Skat (42 % af avancen, vejledende)" v={-f.tax} />
                  <FlipRow k="Gevinst efter skat" v={f.profit} strong />
                </ul>
              )} />
          </div>

          {r.equityCreated > 0 && (
            <div className="mt-4 rounded-xl bg-white/70 p-4 ring-1 ring-inset ring-slate-900/5">
              <p className="text-[14px] font-semibold text-slate-900">Friværdien efter renovering er ca. {kr(rk(r.equityCreated))}</p>
              <p className="mt-1 max-w-[70ch] text-[14px] leading-relaxed text-slate-700">
                Det er forskellen på, hvad boligen er værd bagefter ({kr(rk(i.arv))}), og alt det, I har lagt i den: købspris, omkostninger, renovering og renter, mens der bygges ({kr(rk(r.allIn))}). Pengene står i boligen. Sælger I, får I dem i hånden, minus salgsomkostninger og skat. Beholder I boligen, låner banken jer en del af dem ved omlægningen.
              </p>
            </div>
          )}
        </section>
      ) : (
        <Panel title="Konklusion">
          <p className="text-[14px] text-slate-600">Anbefalingen kræver:</p>
          <ul className="mt-2 space-y-2">{d.missing.map((m) => <li key={m}><Missing text={m} /></li>)}</ul>
        </Panel>
      )}

      <Group title="Før I byder">
        <Pitfalls p={p} d={d} go={go} />
        {p.listing.price && d.value && <Negotiation p={p} d={d} update={update} />}
      </Group>

          {r && i && (
            <Group title="Regnestykket">
              <Panel fold title="1. Køb" meta={`${kr(rk(r.buy.cashNeeded))} egenbetaling`}>
                <Rows rows={[{ label: "Købspris", amount: i.price }, ...r.buy.costs]} />
                <Total label="Lån ved køb" amount={r.buy.loan} note={`${a.buyLtvPct} % belåning`} />
                <Total label="Egenbetaling ved køb" amount={r.buy.cashNeeded} strong />
              </Panel>
              <Panel fold title="2. Renovering" meta={kr(rk(r.rehab.total))}>
                <Rows rows={[{ label: "Renovering (jeres plan)", amount: r.rehab.renovation }, { label: `Uforudset (${a.contingencyPct} %)`, amount: r.rehab.contingency }, ...r.rehab.holdingLines]} />
                <Total label="Renovering i alt" amount={r.rehab.total} strong />
                <Total label="Køb og renovering i alt" amount={r.allIn} />
              </Panel>
              <Panel fold title="3. Omlægning" meta={`${kr(rk(r.cashLeft))} bundet`}>
                <Rows rows={[{ label: `Ny værdi (${a.arvCase === "low" ? "bunden" : "midten"} af markedsværdien)`, amount: i.arv }, { label: `Nyt lån (${a.refiLtvPct} %)`, amount: r.refi.loan }, { label: "Indfri købslånet", amount: -r.refi.payoff }, ...r.refi.costs.map((c) => ({ ...c, amount: -c.amount }))]} />
                <Total label={r.refi.cashOut >= 0 ? "Penge ud ved omlægning" : "Indbetaling ved omlægning"} amount={r.refi.cashOut} strong />
                <Total label="Bundet egenkapital" amount={r.cashLeft} note={`Højest før omlægning: ${kr(r.peakCash)}`} />
              </Panel>
              <Panel fold title="4. Drift pr. måned" meta={krMd(r.monthly.cashflowExPrincipal)}>
                <Rows rows={[
                  { label: "Leje", amount: r.monthly.rent },
                  { label: `Tomgang (${a.vacancyPct} %)`, amount: -r.monthly.vacancy },
                  { label: "Faste udgifter", amount: -r.monthly.costs },
                  { label: `Renter (${pct(a.refiRatePct)})`, amount: -r.monthly.interest },
                  { label: `Bidrag (${pct(a.bidragPct)})`, amount: -r.monthly.bidrag },
                ]} unit="kr/md." />
                <Total label="Cash flow før afdrag" amount={r.monthly.cashflowExPrincipal} strong unit="kr/md." />
                <Rows rows={[{ label: "Afdrag", amount: -r.monthly.principal }]} unit="kr/md." />
                <Total label="Cash flow efter afdrag" amount={r.monthly.cashflow} unit="kr/md." />
                <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[13px] text-slate-700">Stresstest: stiger renten til {pct(r.stress.ratePct)}, bliver cash flow før afdrag <b className="tabular-nums">{krMd(r.stress.cashflow)}</b>, og den samlede ydelse {krMd(r.stress.payment)}</p>
                <Source text="Leje fra trin 4, faste udgifter fra listen til højre, lån fra jeres antagelser. Afdrag er vist for sig, fordi det er opsparing, ikke en udgift." />
              </Panel>
              <Panel fold title="5. Fremskrivning">
                <div className="mb-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-[180px_1fr] sm:items-center">
                  <NumField id="inf" label="Inflation om året" value={a.inflationPct} onChange={(n) => set("inflationPct", Math.min(15, Math.max(0, n)))} suffix="%" step={0.1} />
                  <div>
                    <p className="text-[13px] font-medium text-slate-700">Hvad 1 mio. kr er værd i dagens kroner</p>
                    <dl className="mt-1 grid grid-cols-3 gap-2 text-[13px] tabular-nums">
                      {[5, 10, 20].map((y) => (
                        <div key={y}><dt className="text-[12px] text-slate-500">Om {y} år</dt><dd className="font-semibold text-slate-900">{kr(1_000_000 / Math.pow(1 + a.inflationPct / 100, y))}</dd></div>
                      ))}
                    </dl>
                  </div>
                </div>
                <div className="-mx-4 overflow-x-auto sm:mx-0">
                  <table className="w-full min-w-[560px] text-[13px] tabular-nums">
                    <thead><tr className="border-b border-slate-200 text-left text-[12px] text-slate-500"><th className="py-2 pl-4 font-medium sm:pl-0">Efter</th><th className="px-2 text-right font-medium">Værdi</th><th className="px-2 text-right font-medium">Gæld</th><th className="px-2 text-right font-medium">Friværdi</th><th className="px-2 text-right font-medium">Cash flow i alt</th><th className="px-2 text-right font-medium">Gevinst</th><th className="pr-4 text-right font-medium sm:pr-0">I dagens kroner</th></tr></thead>
                    <tbody>
                      {d.projection.map((row) => (
                        <tr key={row.year} className="border-b border-slate-100">
                          <td className="py-2 pl-4 font-medium sm:pl-0">{row.year} år</td>
                          <td className="px-2 text-right">{kr(row.value)}</td>
                          <td className="px-2 text-right text-slate-600">{kr(row.loan)}</td>
                          <td className="px-2 text-right">{kr(row.equity)}</td>
                          <td className={clsx("px-2 text-right", row.cumulativeCashflow < 0 && "text-rose-700")}>{kr(row.cumulativeCashflow)}</td>
                          <td className="px-2 text-right">{kr(row.nominalGain)}</td>
                          <td className="pr-4 text-right font-semibold sm:pr-0">{kr(row.realGain)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 text-[13px] text-slate-600">Gevinst = friværdi + samlet cash flow − de penge, der stadig står i boligen. &quot;I dagens kroner&quot; trækker inflationen ud. Fremskrivningen bygger på jeres egne satser og er ikke en prognose.</p>
              </Panel>
              <EquityHouse p={p} d={d} />
            </Group>
          )}

        <Group title="Forudsætninger">
          <Panel fold title="Lån og egenkapital" meta={`${kr(a.equity)} · ${pct(a.refiRatePct)}`}>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2"><NumField id="eq" label="Egenkapital" value={a.equity} onChange={(n) => set("equity", n)} suffix="kr" step={10000} /></div>
              <NumField id="bl" label="Belåning ved køb" value={a.buyLtvPct} onChange={(n) => set("buyLtvPct", n)} suffix="%" />
              <NumField id="br" label="Rente ved køb" value={a.buyRatePct} onChange={(n) => set("buyRatePct", n)} suffix="%" step={0.1} />
              <NumField id="rm" label="Renoveringstid" value={a.renovationMonths} onChange={(n) => set("renovationMonths", n)} suffix="mdr." />
              <NumField id="ct" label="Uforudset" value={a.contingencyPct} onChange={(n) => set("contingencyPct", n)} suffix="%" />
              <NumField id="rl" label="Belåning ved omlægning" value={a.refiLtvPct} onChange={(n) => set("refiLtvPct", n)} suffix="%" hint="Op til 80 % i ejerbolig, typisk 60–75 % til udlejning" />
              <NumField id="rr" label="Rente ved omlægning" value={a.refiRatePct} onChange={(n) => set("refiRatePct", n)} suffix="%" step={0.1} />
              <NumField id="bd" label="Bidrag" value={a.bidragPct} onChange={(n) => set("bidragPct", n)} suffix="% om året" step={0.05} />
              <NumField id="rf" label="Låneomkostninger" value={a.refiFeePct} onChange={(n) => set("refiFeePct", n)} suffix="%" step={0.1} />
              <NumField id="ly" label="Løbetid" value={a.loanYears} onChange={(n) => set("loanYears", n)} suffix="år" />
              <NumField id="io" label="Afdragsfrie år" value={a.interestOnlyYears} onChange={(n) => set("interestOnlyYears", n)} suffix="år" />
              <NumField id="vc" label="Tomgang" value={a.vacancyPct} onChange={(n) => set("vacancyPct", n)} suffix="%" />
            </div>
            <p className="mt-4 text-[13px] font-medium text-slate-700">Værdi brugt til omlægning</p>
            <div className="mt-1"><Segmented label="Værdi til omlægning" size="sm" value={a.arvCase} onChange={(x) => set("arvCase", x)} options={[{ id: "low", label: "Bunden (forsigtig)" }, { id: "mid", label: "Midten" }]} /></div>
            <p className="mt-1 text-[12px] text-slate-500">Banken vurderer selv. Bunden er det forsigtige valg.</p>
          </Panel>

          <Panel fold title="Faste udgifter" meta={krMd(d.monthlyCosts)} action={<button type="button" onClick={() => set("costs", [...a.costs, { label: "Ny udgift", amount: 0, source: "Jeres tal" }])} className={btn.ghost}><Plus size={14} /> Tilføj</button>}>
            <ul className="space-y-2">
              {a.costs.map((c, idx) => (
                <li key={idx} className="rounded-lg border border-slate-200 p-2">
                  <div className="flex items-center gap-2">
                    <input aria-label="Udgift" value={c.label} onChange={(e) => set("costs", a.costs.map((x, j) => (j === idx ? { ...x, label: e.target.value } : x)))} className="h-9 min-w-0 flex-1 rounded-md border border-transparent px-1.5 text-[13px] hover:border-slate-200 focus:border-blue-500 focus:outline-none" />
                    <NumberInput aria-label="Beløb pr. måned" value={c.amount} onValueChange={(v) => set("costs", a.costs.map((x, j) => (j === idx ? { ...x, amount: Math.max(0, v ?? 0), source: x.source.startsWith("Jeres") ? x.source : "Jeres tal" } : x)))} className="h-9 w-24 rounded-md border border-slate-300 px-2 text-right text-[13px] tabular-nums" />
                    <button type="button" aria-label="Fjern" onClick={() => set("costs", a.costs.filter((_, j) => j !== idx))} className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={14} /></button>
                  </div>
                  <p className="px-1.5 text-[11px] text-slate-400">{c.source}</p>
                </li>
              ))}
            </ul>
            <p className="mt-3 flex justify-between text-[14px] font-semibold text-slate-900"><span>I alt</span><span className="tabular-nums">{krMd(d.monthlyCosts)}</span></p>
          </Panel>

          <Panel fold title="Fremskrivning" meta={`${pct(a.appreciationPct)} om året`}>
            <div className="grid grid-cols-2 gap-2">
              <NumField id="app" label="Prisstigning" value={a.appreciationPct} onChange={(n) => set("appreciationPct", n)} suffix="%" step={0.1} />
              <NumField id="rg" label="Lejestigning" value={a.rentGrowthPct} onChange={(n) => set("rentGrowthPct", n)} suffix="%" step={0.1} />
            </div>
            <p className="mt-2 text-[12px] text-slate-500">Om året. Reguleret leje stiger typisk kun med nettoprisindekset. Inflationen sættes under &quot;Om 5, 10 og 20 år&quot;.</p>
          </Panel>
        </Group>
    </div>
  );
}

function Way({ testid, title, sub, ok, mid, verdict, reason, figs, more }: { testid: string; title: string; sub: string; ok: boolean; mid: boolean; verdict: string; reason: string | null; figs: { k: string; v: string; tone?: "pos" | "neg" }[]; more: React.ReactNode }) {
  return (
    <article data-testid={testid} className={clsx("rounded-2xl border bg-white p-4", ok ? "border-emerald-300" : "border-slate-200")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h3 className="text-[16px] font-semibold text-slate-900">{title}</h3><p className="text-[12px] text-slate-500">{sub}</p></div>
        <span className={clsx("shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold", ok ? "ni-mint" : mid ? "bg-amber-100 text-amber-900" : "bg-rose-50 text-rose-800")}>{verdict}</span>
      </div>
      {reason && <p className="mt-2 text-[13px] leading-snug text-slate-700">{reason}</p>}
      <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-slate-900/5">{figs.map((x) => <Kpi key={x.k} k={x.k} v={x.v} tone={x.tone} />)}</dl>
      <details className="group mt-2"><summary className="cursor-pointer list-none text-[13px] font-medium text-emerald-800 hover:underline [&::-webkit-details-marker]:hidden">Se mere</summary><div className="mt-2 text-[13px] leading-relaxed text-slate-600">{more}</div></details>
    </article>
  );
}

function FlipRow({ k, v, strong }: { k: string; v: number; strong?: boolean }) {
  return <li className={clsx("flex justify-between gap-3 py-1.5", strong && "font-semibold text-slate-900")}><span>{k}</span><span className={clsx("shrink-0 tabular-nums", v < 0 && !strong && "text-slate-700")}>{kr(Math.round(v / 100) * 100)}</span></li>;
}

function Kpi({ k, v, s, tone }: { k: string; v: string; s?: string; tone?: "pos" | "neg" }) {
  return (
    <div className="min-w-0 bg-white/70 px-3 py-3">
      <dt className="text-[12px] text-slate-500">{k}</dt>
      <dd className={clsx("truncate text-[17px] font-semibold tabular-nums", tone === "pos" ? "text-emerald-700" : tone === "neg" ? "text-rose-700" : "text-slate-900")}>{v}</dd>
      {s && <dd className="truncate text-[11px] text-slate-500">{s}</dd>}
    </div>
  );
}

function Rows({ rows, unit }: { rows: Line[]; unit?: string }) {
  return (
    <ul className="divide-y divide-slate-100 text-[14px]">
      {rows.map((l, idx) => (
        <li key={`${l.label}-${idx}`} className="flex items-start justify-between gap-3 py-1.5">
          <span className="min-w-0 text-slate-700">{l.label}{l.note && <span className="block text-[12px] text-slate-400">{l.note}</span>}</span>
          <span className="shrink-0 tabular-nums text-slate-900">{unit ? krMd(l.amount) : kr(l.amount)}</span>
        </li>
      ))}
    </ul>
  );
}

function Total({ label, amount, note, strong, unit }: { label: string; amount: number; note?: string; strong?: boolean; unit?: string }) {
  return (
    <div className={clsx("mt-1 flex items-start justify-between gap-3 border-t py-2", strong ? "border-slate-300" : "border-slate-100")}>
      <span className={clsx("text-[14px]", strong ? "font-semibold text-slate-900" : "text-slate-700")}>{label}{note && <span className="block text-[12px] font-normal text-slate-400">{note}</span>}</span>
      <span className={clsx("shrink-0 tabular-nums", strong ? "text-[15px] font-semibold" : "text-[14px]", amount < 0 ? "text-rose-700" : "text-slate-900")}>{unit ? krMd(amount) : kr(amount)}</span>
    </div>
  );
}
