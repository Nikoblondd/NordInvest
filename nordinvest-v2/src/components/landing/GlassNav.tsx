"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Menu, X } from "lucide-react";
import { clsx } from "@/lib/clsx";
import { hasAuthCookie } from "@/lib/supabase/lazy";
import { BrandMark } from "./BrandMark";
import { LangToggle } from "@/components/i18n/LangToggle";

const LINKS = [
  { href: "/funktioner", label: "Funktioner" },
  { href: "/deals", label: "Bedste boliger" },
  { href: "/blog", label: "Viden" },
  { href: "/om", label: "Om os" },
];

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={clsx("inline-flex items-center gap-2 font-[family-name:var(--font-display)] text-[22px] font-bold tracking-[-0.03em] text-[#0F1311]", className)}>
      <BrandMark />
      NordInvest
    </span>
  );
}

/**
 * A floating glass bar: mint glass over the green hero, white glass once the page scrolls on.
 * On phones the links open in a glass panel under the bar.
 */
/** For pages without the green hero: the same bar in white glass, with a spacer so content starts below it. */
export function GlassNavSolid({ lang = false }: { lang?: boolean } = {}) {
  return (<><GlassNav solid lang={lang} /><div aria-hidden="true" className="h-[76px] sm:h-[88px]" /></>);
}

export function GlassNav({ solid = false, lang = false }: { solid?: boolean; lang?: boolean } = {}) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [member, setMember] = useState(false);

  useEffect(() => setMember(hasAuthCookie()), []);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > Math.min(560, window.innerHeight * 0.6));
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-6 sm:pt-4">
      <nav
        aria-label="Hovedmenu"
        className={clsx(
          "ni-glass mx-auto flex h-[60px] max-w-[1392px] items-center justify-between gap-3 rounded-full pl-5 pr-2 transition-[background-color,box-shadow,border-color] duration-300 sm:h-[64px] sm:pl-6",
          solid || scrolled || open ? "ni-glass-light" : "ni-glass-mint",
        )}
      >
        <Link href="/?forside" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F1311]" aria-label="NordInvest, forside"><Wordmark /></Link>
        <div className="hidden items-center gap-1 lg:flex">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-full px-4 py-2 text-[15px] font-medium text-[#0F1311]/80 transition-colors hover:bg-[#0F1311]/[0.06] hover:text-[#0F1311] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F1311]">{l.label}</Link>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          {lang && <span className="hidden xl:block"><LangToggle /></span>}
          <Link href={member ? "/app" : "/auth/login?next=/app"} prefetch={false} className="hidden min-h-[44px] items-center rounded-full px-4 text-[15px] font-semibold text-[#0F1311] transition-colors hover:bg-[#0F1311]/[0.06] sm:inline-flex">{member ? "Åbn NordInvest" : "Log ind"}</Link>
          <Link href="/adgang" className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#0F1311] px-4 text-[15px] font-semibold text-white transition-[transform,background-color] hover:bg-[#232826] active:scale-[0.98] sm:min-h-[48px] sm:px-5">
            <span className="sm:hidden">Få adgang</span><span className="hidden sm:inline">Anmod om adgang</span>
          </Link>
          <button type="button" aria-label={open ? "Luk menu" : "Åbn menu"} aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex h-11 w-11 items-center justify-center rounded-full text-[#0F1311] hover:bg-[#0F1311]/[0.06] lg:hidden">
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </nav>
      {open && (
        <div className="ni-glass ni-glass-light ni-menu-panel mx-auto mt-2 max-w-[1392px] rounded-[28px] p-3 lg:hidden">
          <ul>
            {LINKS.map((l) => (
              <li key={l.href}><Link href={l.href} onClick={() => setOpen(false)} className="flex min-h-[52px] items-center justify-between rounded-2xl px-4 text-[17px] font-medium text-[#0F1311] hover:bg-[#0F1311]/[0.05]">{l.label}<ArrowRight size={16} className="text-[#0F1311]/40" /></Link></li>
            ))}
            <li><Link href={member ? "/app" : "/auth/login?next=/app"} prefetch={false} onClick={() => setOpen(false)} className="flex min-h-[52px] items-center justify-between rounded-2xl px-4 text-[17px] font-medium text-[#0F1311] hover:bg-[#0F1311]/[0.05]">{member ? "Åbn NordInvest" : "Log ind"}<ArrowRight size={16} className="text-[#0F1311]/40" /></Link></li>
          </ul>
        </div>
      )}
    </header>
  );
}
