import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { PublicShell } from "@/components/public/PublicShell";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: { absolute: "Personlig gennemgang af en investeringsejendom | NordInvest" },
  description: "Få én bolig eller investeringsejendom gennemgået personligt for 100 kr: tallene med kilder, det der mangler, og spørgsmålene til mægleren. Leveres på mail inden for 2 hverdage.",
  alternates: { canonical: "/gennemgang" },
};

const INCLUDED = [
  "Afkast, cash flow og finansiering regnet igennem, med sælgers tal adskilt fra forudsætningerne",
  "Offentlige oplysninger: BBR, vurdering, grundskyld og lokalplan, med kilde ved hvert tal",
  "Hvad der mangler i materialet, før tallene kan bruges til et bud",
  "De tre spørgsmål, jeg ville stille mægleren",
];

export default function GennemgangPage({ searchParams }: { searchParams: { tak?: string; fejl?: string } }) {
  if (searchParams.tak) {
    return (
      <PublicShell crumbs={[{ href: "/gennemgang", label: "Personlig gennemgang" }]}>
        <section className="mx-auto max-w-[720px] px-4 pb-20 pt-8 sm:px-6">
          <h1 className="text-[36px] font-semibold leading-[1.05] tracking-[-0.03em] sm:text-[44px]">Tak for din bestilling</h1>
          <p className="mt-4 text-[17px] leading-relaxed text-slate-600">Du får gennemgangen på den mail, du betalte med, inden for 2 hverdage. Har du dokumenter som salgsopstilling eller lejeliste, er du velkommen til at sende dem til {site.email}.</p>
        </section>
      </PublicShell>
    );
  }
  return (
    <PublicShell crumbs={[{ href: "/gennemgang", label: "Personlig gennemgang" }]}>
      <section className="mx-auto max-w-[1180px] px-4 pb-20 pt-8 sm:px-6 lg:px-8">
        <h1 className="max-w-3xl text-[36px] font-semibold leading-[1.05] tracking-[-0.03em] sm:text-[48px]">Få én ejendom gennemgået personligt</h1>
        <p className="mt-4 max-w-2xl text-[17px] leading-relaxed text-slate-600">Du sender en bolig eller investeringsejendom, du overvejer. Jeg regner den igennem med NordInvest, læser resultatet selv og sender dig gennemgangen på mail.</p>
        <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
          <div>
            <h2 className="text-[22px] font-semibold tracking-[-0.02em]">Det får du</h2>
            <ul className="mt-4 space-y-3">
              {INCLUDED.map((t) => (
                <li key={t} className="flex gap-3 text-[16px] leading-relaxed text-slate-700"><Check size={18} className="mt-1 shrink-0 text-blue-600" />{t}</li>
              ))}
            </ul>
            <p className="mt-6 text-[15px] leading-relaxed text-slate-600">Gennemgangen er en screening af tallene. Den er ikke investeringsrådgivning eller en vurdering, og den fortæller dig ikke, om du skal købe. Se <Link href="/methodology" className="font-semibold text-blue-700 hover:underline">hvordan vi regner</Link>.</p>
            <p className="mt-4 text-[15px] leading-relaxed text-slate-600">Gennemgangen laves af {site.founder.name}, stifter af NordInvest. {site.business.legalName}, CVR {site.business.cvr}.</p>
          </div>
          <form method="post" action="/api/gennemgang" className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_32px_-12px_rgba(15,23,42,0.12)]">
            <p className="text-[36px] font-semibold tracking-[-0.03em]">100 kr</p>
            <p className="text-[15px] text-slate-600">Engangsbetaling for én ejendom. Intet abonnement.</p>
            <p className="mt-3 text-[15px] text-slate-600">Leveres på mail inden for 2 hverdage. Var den ikke pengene værd, får du dem tilbage: skriv til {site.email}.</p>
            {searchParams.fejl && <p role="alert" className="mt-3 text-[15px] font-medium text-red-700">Betalingen kunne ikke startes. Prøv igen, eller skriv til {site.email}.</p>}
            <label className="mt-4 flex gap-2.5 text-[14px] leading-snug text-slate-600">
              <input type="checkbox" name="samtykke" value="ja" required className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Gennemgangen må gå i gang med det samme. Jeg ved, at <Link href="/juridisk/fortrydelsesret" className="underline">fortrydelsesretten</Link> bortfalder, når den er leveret.</span>
            </label>
            <button type="submit" className="mt-4 inline-flex min-h-[48px] w-full items-center justify-center rounded-lg bg-blue-600 px-5 text-[16px] font-semibold text-white hover:bg-blue-700">Bestil for 100 kr</button>
            <p className="mt-3 text-center text-[13px] text-slate-500">Betaling sker sikkert via Stripe. På næste side skriver du link eller adresse.</p>
          </form>
        </div>
      </section>
    </PublicShell>
  );
}
