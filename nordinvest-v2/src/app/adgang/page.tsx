import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Check, Mail } from "lucide-react";
import { Footer } from "@/components/Footer";
import { geist } from "@/components/home/fonts";
import { GlassNav } from "@/components/landing/GlassNav";
import { AccessForm } from "@/components/landing/AccessForm";
import { createClient } from "@/lib/supabase/server";
import { hasToolAccess } from "@/lib/access";

export const metadata: Metadata = {
  title: "Anmod om adgang",
  description: "Anmod om adgang til NordInvest. Vi tager en samtale på 20 minutter om, hvordan du investerer, og hvad du har brug for, og aftaler derefter pris og adgang.",
  alternates: { canonical: "/adgang" },
};

export default async function AdgangPage(props: { searchParams: Promise<{ kilde?: string }> }) {
  const searchParams = await props.searchParams;
  // A logged-in account without tool access lands here: say so plainly.
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  const waiting = !!user && !hasToolAccess(user);
  return (
    <div className={`${geist.variable} min-h-screen bg-white font-[family-name:var(--font-geist)] text-slate-900 antialiased`}>
      <GlassNav />
      <main className="px-2 pt-2 sm:px-3 sm:pt-3">
        <div className="ni-grain relative isolate overflow-hidden rounded-[28px] bg-[#2C9460] sm:rounded-[32px]">
          <div className="mx-auto grid max-w-[1320px] gap-12 px-5 pb-12 pt-28 sm:px-10 sm:pb-20 sm:pt-36 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
            <div className="text-[#0F1311] lg:pt-4">
              {waiting && (
                <div role="status" className="ni-glass ni-glass-mint mb-8 rounded-2xl px-4 py-3 text-[15px] leading-relaxed">
                  Du er logget ind som <b>{user!.email}</b>, men din konto har ikke adgang til NordInvest endnu. Send en anmodning herunder, så kontakter jeg dig.
                </div>
              )}
              <p className="text-[13px] font-semibold tracking-[0.02em]">Lukket værktøj for private ejendomsinvestorer</p>
              <h1 className="mt-4 font-[family-name:var(--font-display)] text-[44px] font-bold leading-[0.98] tracking-[-0.045em] [text-wrap:balance] sm:text-[64px]">
                Fortæl mig, hvad du har brug for.
              </h1>
              <p className="mt-5 max-w-[32rem] text-[18px] leading-relaxed">Svar på et par korte spørgsmål. Så ringer jeg dig op, og vi finder ud af, om NordInvest kan hjælpe dig.</p>
              <ol className="mt-10 space-y-5">
                {[["Du sender anmodningen", "Det tager 2 minutter."], ["Vi tager en samtale på 20 minutter", "Jeg ringer inden for en arbejdsdag. Vi taler om, hvordan du investerer i dag, og hvad du har brug for."], ["Du får et ærligt svar", "Passer NordInvest til dig, aftaler vi pris, og du får en personlig invitation. Ellers siger jeg det."]].map(([t, d], i) => (
                  <li key={t} className="flex gap-4">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0F1311] text-[14px] font-semibold text-white">{i + 1}</span>
                    <span><span className="block text-[17px] font-semibold">{t}</span><span className="mt-0.5 block max-w-md text-[15px] leading-relaxed">{d}</span></span>
                  </li>
                ))}
              </ol>
              <ul className="mt-9 space-y-2.5 text-[15px] font-medium">
                {["Ingen binding", "Ingen betaling, før vi har talt sammen", "Dine oplysninger bruges kun til at kontakte dig"].map((t) => <li key={t} className="flex items-center gap-2.5"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0F1311] text-white"><Check size={12} strokeWidth={3} /></span>{t}</li>)}
              </ul>
              <div className="ni-glass ni-glass-mint mt-10 flex max-w-md items-center gap-4 rounded-[22px] p-3.5">
                <Image src="/founder.jpg" alt="Nikolaj Blond" width={56} height={56} className="h-14 w-14 shrink-0 rounded-2xl object-cover" priority />
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold">Nikolaj Blond, stifter</p>
                  <Link href="/kontakt?emne=adgang" className="inline-flex min-h-[40px] items-center gap-1.5 text-[15px] font-medium underline-offset-2 hover:underline"><Mail size={14} /> Spørgsmål? Skriv til os</Link>
                </div>
              </div>
            </div>
            <div><AccessForm source={searchParams.kilde ? String(searchParams.kilde).slice(0, 40) : "adgang"} /></div>
          </div>
        </div>
      </main>
      <Footer compact />
    </div>
  );
}
