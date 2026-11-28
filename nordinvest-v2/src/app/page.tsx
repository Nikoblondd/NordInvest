import Link from "next/link";
import { ArrowRight, Calculator, FileSearch, LayoutGrid } from "lucide-react";
import type { Metadata } from "next";
import { GlassNav } from "@/components/landing/GlassNav";
import { HeroCity } from "@/components/landing/HeroCity";
import { TileDefs, TILES } from "@/components/landing/IsoTiles";
import { Footer } from "@/components/Footer";
import { geist } from "@/components/home/fonts";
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
  { Icon: FileSearch, n: "01", t: "Værdi fra tinglyste handler", d: "Markedsværdien som et spænd ud fra handler i området, med sikkerhed og kilde ved hvert tal." },
  { Icon: LayoutGrid, n: "02", t: "Plantegning og renovering", d: "Tegn boligen op, vælg ombygninger med pris og effekt på værdi og leje, og se hvad der ikke kan betale sig." },
  { Icon: Calculator, n: "03", t: "BRRRR med stresstest", d: "Køb, renovering, leje og omlægning i ét regnestykke, med rentestigning og en konklusion, I kan handle på." },
];

const FAQ = [
  { q: "Hvad er NordInvest?", a: "NordInvest (nordinvest.io) er et lukket arbejdsværktøj til private ejendomsinvestorer i Danmark, bygget af Nikolaj Blond (CVR 44701898). Hver bolig bliver et projekt med markedsværdi ud fra tinglyste handler, plantegning, renovering, leje og en BRRRR-beregning. NordInvest har ingen forbindelse til Nordnet, NORD.investments, Nord-Invest ApS eller Nordinvest AB." },
  { q: "Hvordan får jeg adgang?", a: "Du anmoder om adgang med navn og e-mail. Vi tager en kort samtale om, hvordan du investerer, og sender derefter en invitation. Prisen aftales i samtalen, og der er ingen binding." },
  { q: "Hvor kommer tallene fra?", a: "Fra tinglyste handler, BBR og matrikel via Datafordeler, Danmarks Statistik, Plandata og aktive boligannoncer. Kilden står ved hvert tal." },
  { q: "Er det rådgivning?", a: "Nej. NordInvest giver beregninger og overblik. Beslutningen er din, og ved køb anbefaler vi altid en købers rådgiver." },
  { q: "Jeg har allerede en konto. Hvordan logger jeg ind?", a: "Tryk Log ind øverst. Du forbliver logget ind på enheden, og næste gang går nordinvest.io direkte til dine projekter." },
];

/* On phones the two buttons share one row, as on the computer. */
const phonePill = "max-sm:min-h-[50px] max-sm:flex-1 max-sm:px-3 max-sm:text-[15px]";
const pill = "inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full px-6 text-[16px] font-semibold transition-[transform,background-color,border-color] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4";

export default function Home() {
  return (
    <div className={`${geist.variable} min-h-screen bg-white font-[family-name:var(--font-geist)] text-[#0F1311] antialiased`}>
      <GlassNav />

      <main>
        {/* Hero: a green card with grain, the town on the right */}
        <section className="px-2 pt-2 sm:px-3 sm:pt-3">
          <div className="ni-grain relative isolate overflow-hidden rounded-[28px] bg-[#2C9460] sm:rounded-[32px]">
            <HeroCity chips anchor="xMinYMid slice" className="ni-fade-left absolute inset-y-0 right-0 hidden w-[74%] lg:block" />
            <div className="relative mx-auto flex max-w-[1392px] flex-col justify-center px-5 pb-6 pt-24 sm:min-h-[600px] sm:px-10 sm:pb-10 sm:pt-28 lg:min-h-[760px] lg:pb-20 lg:pt-32">
              <div className="max-w-[560px]">
                <p className="ni-rise text-[13px] font-semibold tracking-[0.02em] text-[#0F1311]">Lukket værktøj for private ejendomsinvestorer</p>
                <h1 className="ni-rise mt-4 font-[family-name:var(--font-display)] text-[52px] font-bold leading-[0.95] tracking-[-0.045em] text-[#0F1311] [--i:1] sm:text-[84px]"><span className="sr-only">NordInvest: </span>Regn den til bunds.</h1>
                <p className="ni-rise mt-5 max-w-[30rem] text-[17px] leading-[1.55] text-[#0F1311] [--i:2] sm:mt-6 sm:text-[19px]">
                  Værdi ud fra tinglyste handler, plantegning, renovering, leje og BRRRR med stresstest. Hver bolig i Danmark, regnet før du byder.
                </p>
                <div className="ni-rise mt-7 flex gap-2.5 [--i:3] sm:mt-8 sm:gap-3 sm:items-center">
                  <Link href="/adgang" className={`${pill} ${phonePill} bg-[#0F1311] text-white hover:bg-[#232826] focus-visible:ring-[#0F1311]/25`}>Anmod om adgang <ArrowRight size={17} className="max-sm:hidden" /></Link>
                  <Link href="/auth/login?next=/app" prefetch={false} className={`${pill} ${phonePill} ni-glass ni-glass-mint text-[#0F1311] hover:bg-white/80 focus-visible:ring-white/60`}>Log ind</Link>
                </div>
                <p className="ni-rise mt-3.5 text-[14px] text-[#0F1311] [--i:4] sm:mt-4">Adgang efter en personlig samtale. Ingen binding.</p>
              </div>
            </div>
            {/* the town under the text on phones and tablets, with example figures as on the computer */}
            <div className="relative lg:hidden">
              <HeroCity className="ni-fade-top relative h-[290px] w-full sm:-mt-2 sm:h-[440px]" />
              <p className="ni-chip ni-glass ni-glass-light absolute left-4 top-6 rounded-2xl px-3.5 py-2 text-[#0F1311] [--i:1] sm:left-10"><span className="block text-[11px] font-medium text-[#0F1311]/60">Udlejning, cash flow</span><span className="block font-[family-name:var(--font-display)] text-[16px] font-semibold">+1.240 kr./md.</span></p>
              <p className="ni-chip ni-glass ni-glass-light absolute bottom-12 right-4 rounded-2xl px-3.5 py-2 text-[#0F1311] [--i:2] sm:right-10"><span className="block text-[11px] font-medium text-[#0F1311]/60">Værdi efter renovering</span><span className="block font-[family-name:var(--font-display)] text-[16px] font-semibold">3,1–3,4 mio. kr.</span></p>
            </div>
            <p className="absolute bottom-3 right-5 text-[12px] font-medium text-[#0F1311] sm:bottom-4 sm:right-8">Eksempeltal</p>
          </div>
        </section>

        {/* Six kinds of investment */}
        <section aria-labelledby="strategier" className="mx-auto max-w-[1180px] px-5 pb-10 pt-20 sm:px-8 sm:pt-28">
          <h2 id="strategier" className="max-w-[720px] font-[family-name:var(--font-display)] text-[34px] font-semibold leading-[1.08] tracking-[-0.035em] [text-wrap:balance] sm:text-[44px]">Hver bolig er forskellig. Det skal regnestykket også være.</h2>
          <p className="mt-4 max-w-[620px] text-[18px] leading-relaxed text-[#0F1311]/70">Udlejning, flip, BRRRR eller erhverv. NordInvest stiller de spørgsmål, der passer til planen, og regner resten.</p>
          <TileDefs />
          <ul className="mt-12 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-6">
            {TILES.map((t, i) => (
              <li key={t.key} className="ni-tile group text-center" style={{ ["--i" as string]: i }}>
                <div className="mx-auto w-[150px] transition-transform duration-300 ease-[cubic-bezier(.23,1,.32,1)] group-hover:-translate-y-1.5">{t.art}</div>
                <h3 className="mt-3 text-[17px] font-semibold">{t.title}</h3>
                <p className="mt-0.5 text-[14px] text-[#0F1311]/60">{t.sub}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* What it does */}
        <section aria-label="Hvad NordInvest gør" className="mx-auto max-w-[1180px] px-5 pb-16 pt-10 sm:px-8 sm:pb-24">
          <ul className="grid gap-4 md:grid-cols-3 md:gap-5">
            {POINTS.map(({ Icon, n, t, d }) => (
              <li key={n} className="rounded-[24px] bg-[#F2F3F1] p-6 sm:p-7">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#0F1311] shadow-[0_2px_8px_-2px_rgba(15,19,17,0.18)]"><Icon size={19} strokeWidth={1.8} /></span>
                <h2 className="mt-5 text-[20px] font-semibold tracking-[-0.015em]">{t}</h2>
                <p className="mt-2 text-[16px] leading-relaxed text-[#0F1311]/70">{d}</p>
              </li>
            ))}
          </ul>
          <div className="mt-10 flex justify-center">
            <Link href="/adgang" className={`${pill} bg-[#0F1311] text-white hover:bg-[#232826] focus-visible:ring-[#0F1311]/25`}>Anmod om adgang <ArrowRight size={17} /></Link>
          </div>
        </section>

        {/* Questions */}
        <section className="px-2 pb-2 sm:px-3 sm:pb-3">
          <div className="mx-auto grid max-w-[1392px] gap-10 rounded-[28px] bg-[#F2F3F1] px-5 py-14 sm:rounded-[32px] sm:px-10 lg:grid-cols-[0.8fr_1.2fr] lg:py-20">
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-[34px] font-semibold leading-tight tracking-[-0.035em] sm:text-[40px]">Spørgsmål</h2>
              <p className="mt-3 max-w-sm text-[16px] leading-relaxed text-[#0F1311]/70">Noget andet? Skriv til <a href={`mailto:${site.email}`} className="font-semibold text-[#17603A] underline underline-offset-2">{site.email}</a>.</p>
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
