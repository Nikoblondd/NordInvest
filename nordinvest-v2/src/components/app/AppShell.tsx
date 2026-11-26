"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Calculator, CircleHelp, Compass, FolderOpen, Home, KeyRound, LayoutGrid, ListChecks, LogOut, Mail, Map as MapIcon, Menu as MenuIcon, Monitor, Moon, Plus, Search, Settings, Sun, X } from "lucide-react";
import Link from "next/link";
import { BrandMark } from "@/components/landing/BrandMark";
import { Avatar } from "@astryxdesign/core/Avatar";
import { DropdownMenu, DropdownMenuDivider, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@astryxdesign/core/DropdownMenu";
import { clsx } from "@/lib/clsx";
import { Tour, startTour } from "./Tour";

/*
 * The NordInvest workspace frame, in glass over a soft green wash: a floating rail with the places of
 * the product, a floating top bar with one centred field that both adds a property (paste a link) and
 * finds your own, and a glass tab bar on phones. Every page under /app sits in it.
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
  const [menu, setMenu] = useState(false);
  const pickTheme = (t: Theme) => {
    setTheme(t);
    document.cookie = `ni_theme=${t}; path=/; max-age=31536000; samesite=lax`;
    window.dispatchEvent(new CustomEvent("ni-theme", { detail: t }));
  };
  const active = (href: string) => (href === "/app" ? path === "/app" : path === href || path.startsWith(`${href}/`));
  const count = (href: string) => (href === "/app/projekter" ? counts.projects : href === "/app/find" ? counts.fresh : 0);

  // Close the phone menu on navigation and on Escape.
  useEffect(() => setMenu(false), [path]);
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menu]);

  const rail = <Rail user={user} active={active} count={count} />;

  return (
    <div data-app-root className={clsx(THEME_CLASS[theme], "relative isolate min-h-[100dvh]")}>
      <div aria-hidden="true" className="ni-app-bg" />

      {/* The rail: a glass panel floating at the left edge on wide screens. */}
      <aside data-tour="nav" aria-label="Hovedmenu" className="ni-pane fixed bottom-3 left-3 top-3 z-30 hidden w-[248px] flex-col rounded-[28px] lg:flex">{rail}</aside>

      {/* On phones and tablets the rail opens as a glass drawer. */}
      {menu && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" aria-label="Luk menu" onClick={() => setMenu(false)} className="ni-scrim absolute inset-0" />
          <aside aria-label="Hovedmenu" className="ni-pane ni-pane-strong ni-drawer absolute bottom-3 left-3 top-3 flex w-[min(300px,calc(100vw-24px))] flex-col rounded-[28px]">{rail}</aside>
        </div>
      )}

      <div className="relative z-10 lg:pl-[260px]">
        <header className="sticky top-0 z-20 px-3 pt-3">
          <div className="ni-pane flex flex-wrap items-center gap-2 rounded-[26px] p-2 md:grid md:h-[60px] md:grid-cols-[1fr_minmax(0,560px)_1fr] md:flex-nowrap md:rounded-full md:p-0 md:px-2">
            <div className="flex min-w-0 items-center gap-1">
              <button type="button" aria-label="Åbn menu" aria-expanded={menu} onClick={() => setMenu(true)} className="ni-iconbtn lg:hidden"><MenuIcon size={20} /></button>
              <Link href="/app" className="flex items-center gap-2 rounded-full px-1.5 font-[family-name:var(--font-display)] text-[19px] font-bold tracking-[-0.03em] text-[rgb(var(--ink))] lg:hidden"><BrandMark size={26} />NordInvest</Link>
            </div>
            <div className="order-last w-full md:order-none md:w-auto"><QuickFind props={props} /></div>
            <div className="ml-auto flex items-center justify-end gap-2">
              <Link href="/app/projekter/ny" data-tour="add" className="ni-cta"><Plus size={17} strokeWidth={2.2} /><span className="hidden sm:inline">Nyt projekt</span></Link>
              <UserMenu user={user} theme={theme} onTheme={pickTheme} />
            </div>
          </div>
        </header>
        <div id="indhold" className="min-w-0 pb-28 lg:pb-10">{children}</div>
      </div>

      {/* Phones: the five main places in a glass tab bar. */}
      <nav aria-label="Genveje" className="ni-pane fixed inset-x-3 bottom-3 z-30 grid h-[64px] grid-cols-5 rounded-[24px] px-1 md:hidden">
        {NAV.filter((n) => n.phone !== false).map(({ href, label, short, Icon }) => (
          <Link key={href} href={href} aria-current={active(href) ? "page" : undefined} className="ni-tab">
            <Icon size={20} strokeWidth={active(href) ? 2.2 : 1.8} />
            <span>{short ?? label}</span>
          </Link>
        ))}
      </nav>

      <Tour name={user.name.split(" ")[0]} initial={user.tour} />
    </div>
  );
}

function Rail({ user, active, count }: { user: ShellUser; active: (href: string) => boolean; count: (href: string) => number }) {
  return (
    <>
      <Link href="/app" className="mx-2 mt-2 flex h-12 items-center gap-2.5 rounded-2xl px-2 font-[family-name:var(--font-display)] text-[21px] font-bold tracking-[-0.03em] text-[rgb(var(--ink))]">
        <BrandMark size={30} />NordInvest
      </Link>
      <nav className="mt-4 flex-1 overflow-y-auto px-2" aria-label="Sider">
        <ul className="space-y-0.5">
          {NAV.map(({ href, label, Icon, tour }) => {
            const n = count(href);
            const on = active(href);
            return (
              <li key={href}>
                <Link href={href} data-tour={tour} aria-current={on ? "page" : undefined} className="ni-navitem">
                  <Icon size={18} strokeWidth={on ? 2.1 : 1.8} className="ni-navicon" />
                  <span className="truncate">{label}</span>
                  {n > 0 && <span className={clsx("ni-count", href === "/app/find" && "ni-count-new")}>{n}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
        {user.admin && (
          <>
            <p className="mb-1 mt-6 px-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-500">Administration</p>
            <ul>
              {ADMIN.map(({ href, label, Icon }) => (
                <li key={href}><Link href={href} aria-current={active(href) ? "page" : undefined} className="ni-navitem"><Icon size={18} strokeWidth={1.8} className="ni-navicon" /><span className="truncate">{label}</span></Link></li>
              ))}
            </ul>
          </>
        )}
      </nav>
      <div className="m-2 rounded-[20px] p-1 ni-well">
        <button type="button" onClick={startTour} className="ni-navitem ni-navitem-sm"><CircleHelp size={17} strokeWidth={1.8} className="ni-navicon" />Vis guiden igen</button>
        <Link href="/app/kontakt" aria-current={active("/app/kontakt") ? "page" : undefined} className="ni-navitem ni-navitem-sm"><Mail size={17} strokeWidth={1.8} className="ni-navicon" />Kontakt</Link>
        <Link href="/app/konto" aria-current={active("/app/konto") ? "page" : undefined} className="ni-navitem ni-navitem-sm"><Settings size={17} strokeWidth={1.8} className="ni-navicon" />Konto</Link>
      </div>
    </>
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
    <div ref={box} data-tour="quickfind" className="relative w-full min-w-0">
      <label htmlFor="quickfind" className="sr-only">Indsæt et boliglink eller søg i projekterne</label>
      <div className="ni-search">
        <Search size={17} strokeWidth={2} className="shrink-0 text-slate-500" />
        <input id="quickfind" value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0); }} onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); submit(); }
            if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, Math.max(0, matches.length - 1))); }
            if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
            if (e.key === "Escape") setOpen(false);
          }}
          placeholder="Indsæt et boliglink eller søg i projekterne" autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-[15px] text-slate-900 outline-none placeholder:text-slate-500" />
        {q ? <button type="button" aria-label="Ryd" onClick={() => setQ("")} className="flex h-7 w-7 items-center justify-center rounded-full text-slate-500 hover:bg-slate-900/5 hover:text-slate-900"><X size={15} /></button>
          : <kbd className="ni-kbd hidden md:inline-flex">⌘K</kbd>}
      </div>
      {open && q.trim() && (
        <div className="ni-pane ni-pane-strong absolute inset-x-0 top-[52px] z-40 overflow-hidden rounded-[22px] p-1.5">
          {isLink ? (
            <button type="button" onClick={submit} className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-slate-900/5">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-50 text-blue-700"><Calculator size={17} /></span>
              <span className="min-w-0"><span className="block text-[14px] font-semibold text-slate-900">Opret projekt fra linket</span><span className="block truncate text-[13px] text-slate-500">{q.trim()}</span></span>
            </button>
          ) : matches.length ? (
            <ul role="listbox" aria-label="Projekter">
              {matches.map((p, i) => (
                <li key={p.id} role="option" aria-selected={i === hi}>
                  <button type="button" onMouseEnter={() => setHi(i)} onClick={() => go(`/app/projekter/${p.id}`)} className={clsx("flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left", i === hi && "bg-slate-900/5")}>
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
          <button type="button" {...trigger} data-tour="help" aria-label="Konto" className="rounded-full ring-2 ring-white/70 transition-transform active:scale-95">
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
