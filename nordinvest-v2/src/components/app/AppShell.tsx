"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Calculator, CircleHelp, Compass, FolderOpen, Home, KeyRound, LayoutGrid, ListChecks, LogOut, Mail, Map as MapIcon, Monitor, Moon, Plus, Search, Settings, Sun, X } from "lucide-react";
import { AppShell as AstryxShell } from "@astryxdesign/core/AppShell";
import { SideNav, SideNavHeading, SideNavItem, SideNavSection } from "@astryxdesign/core/SideNav";
import { TopNav } from "@astryxdesign/core/TopNav";
import { Button } from "@astryxdesign/core/Button";
import { Badge } from "@astryxdesign/core/Badge";
import { Avatar } from "@astryxdesign/core/Avatar";
import { HStack } from "@astryxdesign/core/HStack";
import { DropdownMenu, DropdownMenuDivider, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@astryxdesign/core/DropdownMenu";
import { clsx } from "@/lib/clsx";
import { Tour, startTour } from "./Tour";

/*
 * The NordInvest workspace frame: a dark rail with the five places of the
 * product, a top bar with one field that both adds a property (paste a link)
 * and finds your own, and a tab bar on phones. Every page under /app sits in it.
 */

export type ShellUser = { name: string; email: string; admin: boolean; tour: string | null };
export type ShellProperty = { id: string; address: string };

export const NAV: { href: string; label: string; short?: string; Icon: typeof Search; tour: string; phone?: false }[] = [
  { href: "/app", label: "Overblik", Icon: LayoutGrid, tour: "nav-overblik" },
  { href: "/app/projekter", label: "Projekter", Icon: FolderOpen, tour: "nav-projekter" },
  { href: "/app/find", label: "Find boliger", short: "Find", Icon: Search, tour: "nav-find" },
  { href: "/app/kort", label: "Kort over byggeri", short: "Kort", Icon: MapIcon, tour: "nav-kort" },
  { href: "/app/omraade", label: "Mit område", short: "Område", Icon: Compass, tour: "nav-omraade", phone: false },
  { href: "/app/prisliste", label: "Prisliste", Icon: ListChecks, tour: "nav-prisliste", phone: false },
  { href: "/app/analyser", label: "Hurtig analyse", short: "Analyse", Icon: Calculator, tour: "nav-analyser" },
];

const ADMIN = [
  { href: "/app/admin/adgang", label: "Anmodninger", Icon: KeyRound },
];

export type Theme = "auto" | "light" | "dark";
export const THEME_CLASS: Record<Theme, string> = { auto: "theme-auto", light: "theme-light", dark: "theme-dark" };

export function AppShell({ user, props, counts, theme: initialTheme = "auto", children }: { user: ShellUser; props: ShellProperty[]; counts: { projects: number; fresh: number }; theme?: Theme; children: React.ReactNode }) {
  const path = usePathname();
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const pickTheme = (t: Theme) => {
    setTheme(t);
    document.cookie = `ni_theme=${t}; path=/; max-age=31536000; samesite=lax`;
    window.dispatchEvent(new CustomEvent("ni-theme", { detail: t }));
  };
  const active = (href: string) => (href === "/app" ? path === "/app" : path === href || path.startsWith(`${href}/`));
  const count = (href: string) => (href === "/app/projekter" ? counts.projects : href === "/app/find" ? counts.fresh : 0);

  return (
    <div data-app-root className={THEME_CLASS[theme]}>
      <AstryxShell
        height="auto"
        variant="elevated"
        contentPadding={0}
        topNav={
          <TopNav
            label="Søgning og konto"
            startContent={<QuickFind props={props} />}
            endContent={
              <HStack gap={2} vAlign="center">
                <Button label="Nyt projekt" variant="primary" href="/app/projekter/ny" icon={<Plus size={16} />} data-tour="add" />
                <UserMenu user={user} theme={theme} onTheme={pickTheme} />
              </HStack>
            }
          />
        }
        sideNav={
          <SideNav
            collapsible
            data-tour="nav"
            header={<SideNavHeading heading="NordInvest" headingHref="/app" icon={<Image src="/nordinvest-logo.png" alt="" width={28} height={28} />} />}
            footer={
              <SideNavSection title="Hjælp" isHeaderHidden>
                <SideNavItem label="Vis guiden igen" icon={CircleHelp} onClick={startTour} />
                <SideNavItem label="Kontakt" icon={Mail} href="/app/kontakt" isSelected={active("/app/kontakt")} />
                <SideNavItem label="Konto" icon={Settings} href="/app/konto" isSelected={active("/app/konto")} />
              </SideNavSection>
            }
          >
            <SideNavSection title="Hovedmenu" isHeaderHidden>
              {NAV.map(({ href, label, Icon, tour }) => {
                const n = count(href);
                return (
                  <SideNavItem key={href} label={label} icon={Icon} href={href} isSelected={active(href)} data-tour={tour}
                    endContent={n > 0 ? <Badge label={n} variant={href === "/app/find" ? "info" : "neutral"} /> : undefined} />
                );
              })}
            </SideNavSection>
            {user.admin && (
              <SideNavSection title="Administration">
                {ADMIN.map(({ href, label, Icon }) => <SideNavItem key={href} label={label} icon={Icon} href={href} isSelected={active(href)} />)}
              </SideNavSection>
            )}
          </SideNav>
        }
      >
        <div id="indhold" className="min-w-0 pb-10">{children}</div>
      </AstryxShell>
      <Tour name={user.name.split(" ")[0]} initial={user.tour} />
    </div>
  );
}

/** One field: paste a listing link to analyse it, or type to find one of your own properties. */
function QuickFind({ props }: { props: ShellProperty[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const isLink = /^https?:\/\/\S+\.\S+/i.test(q.trim());
  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t || isLink) return [];
    return props.filter((p) => p.address.toLowerCase().includes(t)).slice(0, 6);
  }, [q, props, isLink]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); box.current?.querySelector("input")?.focus(); }
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, []);

  const go = (href: string) => { setOpen(false); setQ(""); router.push(href); };
  const submit = () => {
    if (isLink) return go(`/app/projekter/ny?url=${encodeURIComponent(q.trim())}`);
    if (matches[hi]) return go(`/app/projekter/${matches[hi].id}`);
  };

  return (
    <div ref={box} data-tour="quickfind" className="relative min-w-0 flex-1 sm:max-w-[520px]">
      <label htmlFor="quickfind" className="sr-only">Indsæt et boliglink eller søg i projekterne</label>
      <div className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 focus-within:border-blue-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-100">
        <Search size={16} className="shrink-0 text-slate-400" />
        <input id="quickfind" value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0); }} onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); submit(); }
            if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, Math.max(0, matches.length - 1))); }
            if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
            if (e.key === "Escape") setOpen(false);
          }}
          placeholder="Indsæt et boliglink eller søg i projekterne" autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-[15px] text-slate-900 outline-none placeholder:text-slate-400" />
        {q ? <button type="button" aria-label="Ryd" onClick={() => setQ("")} className="text-slate-400 hover:text-slate-600"><X size={15} /></button>
          : <kbd className="hidden rounded border border-slate-200 bg-white px-1.5 text-[11px] font-medium text-slate-400 md:block">⌘K</kbd>}
      </div>
      {open && q.trim() && (
        <div className="absolute inset-x-0 top-12 z-40 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10">
          {isLink ? (
            <button type="button" onClick={submit} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-700"><Calculator size={17} /></span>
              <span className="min-w-0"><span className="block text-[14px] font-semibold text-slate-900">Opret projekt fra linket</span><span className="block truncate text-[13px] text-slate-500">{q.trim()}</span></span>
            </button>
          ) : matches.length ? (
            <ul role="listbox" aria-label="Projekter">
              {matches.map((p, i) => (
                <li key={p.id} role="option" aria-selected={i === hi}>
                  <button type="button" onMouseEnter={() => setHi(i)} onClick={() => go(`/app/projekter/${p.id}`)} className={clsx("flex w-full items-center gap-3 px-4 py-2.5 text-left", i === hi && "bg-slate-50")}>
                    <Home size={16} className="shrink-0 text-slate-400" /><span className="truncate text-[14px] text-slate-900">{p.address}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-3 text-[14px] text-slate-500">Intet projekt matcher. Indsæt et link fra Boligsiden, Home eller EDC for at oprette et.</p>
          )}
        </div>
      )}
    </div>
  );
}

const THEMES: { id: Theme; label: string; Icon: typeof Sun }[] = [
  { id: "light", label: "Lys", Icon: Sun },
  { id: "dark", label: "Mørk", Icon: Moon },
  { id: "auto", label: "System", Icon: Monitor },
];

function UserMenu({ user, theme, onTheme }: { user: ShellUser; theme: Theme; onTheme: (t: Theme) => void }) {
  const out = useRef<HTMLFormElement>(null);
  return (
    <>
      <DropdownMenu
        hasChevron={false}
        alignment="end"
        menuWidth={260}
        renderTrigger={(trigger) => (
          <button type="button" {...trigger} data-tour="help" aria-label="Konto">
            <Avatar name={user.name || user.email} alt={user.name || "Din konto"} size="md" tooltip={false} />
          </button>
        )}
      >
        <DropdownMenuItem label={user.name || "Din konto"} description={user.email} href="/app/konto" />
        <DropdownMenuDivider />
        <DropdownMenuRadioGroup label="Udseende" value={theme} onChange={(v) => onTheme(v as Theme)} hasCloseOnSelect={false}>
          {THEMES.map(({ id, label, Icon }) => <DropdownMenuRadioItem key={id} value={id} label={label} icon={Icon} />)}
        </DropdownMenuRadioGroup>
        <DropdownMenuDivider />
        <DropdownMenuItem label="Konto og partner" icon={Settings} href="/app/konto" />
        <DropdownMenuItem label="Vis guiden igen" icon={CircleHelp} onClick={startTour} />
        <DropdownMenuItem label="Kontakt" icon={Mail} href="/app/kontakt" />
        {user.admin && <DropdownMenuItem label="Anmodninger (admin)" icon={KeyRound} href="/app/admin/adgang" />}
        <DropdownMenuDivider />
        <DropdownMenuItem label="Log ud" icon={LogOut} variant="destructive" onClick={() => out.current?.requestSubmit()} />
      </DropdownMenu>
      <form ref={out} action="/auth/signout" method="post" hidden />
    </>
  );
}
