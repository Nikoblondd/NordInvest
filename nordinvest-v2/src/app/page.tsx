import Link from "next/link";
import Image from "next/image";
import { ArrowRight, LogIn } from "lucide-react";
import type { Metadata } from "next";
import { LandingNav } from "@/components/landing/LandingNav";
import { Footer } from "@/components/Footer";
import { Faq } from "@/components/landing/Faq";
import { site } from "@/lib/site";

/*
 * The front door. NordInvest is a closed tool now, so the page says what it is,
 * lets members log in and lets others ask for access. Everything else lives in /app.
 * Members with a session never see it: the middleware sends them to /app.
 */

export const metadata: Metadata = {
  title: { absolute: "NordInvest · Arbejdsværktøj til danske ejendomsinvestorer" },
  description: "Værdi ud fra tinglyste handler, plantegning, renovering, leje og BRRRR med stresstest på hver bolig. Lukket værktøj for private ejendomsinvestorer, adgang efter en personlig samtale.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "NordInvest · Arbejdsværktøj til danske ejendomsinvestorer",
    description: "Hver bolig regnet til bunds: værdi, renovering, leje og BRRRR. Adgang efter en personlig samtale.",
    url: "https://nordinvest.io",
  },
};

const POINTS = [
  { n: "01", t: "Værdi fra tinglyste handler", d: "Markedsværdien som et spænd ud fra handler i området, med sikkerhed og kilde ved hvert tal." },
  { n: "02", t: "Plantegning og renovering", d: "Tegn boligen op, vælg ombygninger med pris og effekt på værdi og leje, og se hvad der ikke kan betale sig." },
  { n: "03", t: "BRRRR med stresstest", d: "Køb, renovering, leje og omlægning i ét regnestykke, med rentestigning og en konklusion, I kan handle på." },
];

const FAQ = [
  { q: "Hvad er NordInvest?", a: "NordInvest (nordinvest.io) er et lukket arbejdsværktøj til private ejendomsinvestorer i Danmark, bygget af Nikolaj Blond (CVR 44701898). Hver bolig bliver et projekt med markedsværdi ud fra tinglyste handler, plantegning, renovering, leje og en BRRRR-beregning. NordInvest har ingen forbindelse til Nordnet, NORD.investments, Nord-Invest ApS eller Nordinvest AB." },
  { q: "Hvordan får jeg adgang?", a: "Du anmoder om adgang med navn og e-mail. Vi tager en kort samtale om, hvordan du investerer, og sender derefter en invitation. Prisen aftales i samtalen, og der er ingen binding." },
  { q: "Hvor kommer tallene fra?", a: "Fra tinglyste handler, BBR og matrikel via Datafordeler, Danmarks Statistik, Plandata og aktive boligannoncer. Kilden står ved hvert tal." },
  { q: "Er det rådgivning?", a: "Nej. NordInvest giver beregninger og overblik. Beslutningen er din, og ved køb anbefaler vi altid en købers rådgiver." },
  { q: "Jeg har allerede en konto. Hvordan logger jeg ind?", a: "Tryk Log ind øverst. Du forbliver logget ind på enheden, og næste gang går nordinvest.io direkte til dine projekter." },
];

const btnBase = "inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg px-5 text-[16px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 active:translate-y-px max-sm:w-full";

export default function Home() {
  return (
    <div className="min-h-screen bg-page text-slate-900 antialiased">
      <LandingNav minimal />

      <main>
        <section className="mx-auto grid max-w-[1240px] items-center gap-12 px-4 pb-16 pt-12 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16 lg:pb-24 lg:pt-20">
          <div>
            <p className="text-[13px] font-medium tracking-[0.04em] text-slate-500">LUKKET VÆRKTØJ · FOR PRIVATE EJENDOMSINVESTORER</p>
            <h1 className="mt-5 text-[40px] font-semibold leading-[1.04] tracking-[-0.035em] text-ink [text-wrap:balance] sm:text-[56px]">
              Hver bolig regnet til bunds, <span className="text-blue-600">før I byder.</span>
            </h1>
            <p className="mt-5 max-w-[32rem] text-[18px] leading-relaxed text-slate-600">
              Værdi ud fra tinglyste handler, plantegning, renovering, leje og BRRRR med stresstest. Samlet på boligen, og delt med din partner.
            </p>
            <div className="mt-8 grid gap-3 sm:flex sm:flex-wrap">
              <Link href="/auth/login?next=/app" prefetch={false} className={`${btnBase} bg-blue-600 text-white hover:bg-blue-700 focus-visible:ring-blue-200`}><LogIn size={17} /> Log ind</Link>
              <Link href="/adgang" className={`${btnBase} border border-slate-300 bg-white text-slate-900 hover:border-slate-400 focus-visible:ring-slate-200`}>Anmod om adgang <ArrowRight size={17} /></Link>
            </div>
            <p className="mt-4 text-[14px] text-slate-500">Adgang efter en personlig samtale. Du forbliver logget ind på din enhed.</p>
          </div>
          <figure className="relative min-w-0">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_24px_60px_-28px_rgb(var(--ink)/0.35)]">
              <Image src="/landing/app-projekt.jpg" alt="NordInvest-projekt for en ejerlejlighed i Aarhus: udbudspris, værdi før og efter renovering, cash flow og konklusion" width={1440} height={900} priority sizes="(min-width: 1024px) 680px, 100vw" className="h-auto w-full" />
            </div>
          </figure>
        </section>

        <section aria-label="Hvad NordInvest gør" className="border-t border-slate-200 bg-white">
          <ol className="mx-auto grid max-w-[1240px] gap-10 px-4 py-14 sm:px-8 md:grid-cols-3 md:gap-12 lg:py-20">
            {POINTS.map((p) => (
              <li key={p.n} className="maale-top pt-6">
                <span className="figure text-[13px] text-blue-600">{p.n}</span>
                <h2 className="mt-2 text-[20px] font-semibold tracking-[-0.02em] text-ink">{p.t}</h2>
                <p className="mt-2 text-[15px] leading-relaxed text-slate-600">{p.d}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="border-t border-slate-200">
          <div className="mx-auto grid max-w-[1240px] gap-10 px-4 py-14 sm:px-8 lg:grid-cols-[0.8fr_1.2fr] lg:py-20">
            <div>
              <h2 className="text-[30px] font-semibold leading-tight tracking-[-0.03em] text-ink sm:text-[36px]">Spørgsmål</h2>
              <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-slate-600">Noget andet? Skriv til <a href={`mailto:${site.email}`} className="font-medium text-blue-700 underline underline-offset-2">{site.email}</a>.</p>
            </div>
            <Faq items={FAQ} />
          </div>
        </section>
      </main>

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) }) }} />
      <Footer compact />
    </div>
  );
}
